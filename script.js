document.addEventListener("DOMContentLoaded", function () {
  "use strict";

  // صفحه مستقل کتاب‌های یک ناشر؛ با پارامترهای URL فعال می‌شود.
  const publisherPageParams = new URLSearchParams(window.location.search);
  const publisherPageId = publisherPageParams.get("publisherId") || "";
  const publisherPageName = publisherPageParams.get("publisher") || "";
  const isPublisherBooksPage = Boolean(publisherPageId || publisherPageName);
  if (isPublisherBooksPage) {
    document.body.classList.add("all-products-page", "search-results-page", "publisher-books-page");
  }

  // =====================================================
  // تنظیمات فروشگاه
  // =====================================================

  const DEFAULT_STORE_SETTINGS = {
    storeName: "کتاب رحمانی",
    siteTitle: "کتاب رحمانی",
    siteDescription: "فروشگاه کتاب، قرآن و محصولات فرهنگی کتاب رحمانی",
    logo: "",
    storePhone: "",
    storeEmail: "",
    storeAddress: "",
    siteEnabled: true,
    maintenanceMessage:
      "سایت در حال بروزرسانی است. لطفاً کمی بعد دوباره مراجعه کنید.",
    showPhone: true,
    showEmail: true,
  };

  function readStorage(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value === null ? fallback : value;
    } catch {
      return fallback;
    }
  }

  // هر حساب فضای ذخیره‌سازی مستقل دارد؛ کلیدهای قدیمی فقط یک‌بار
  // به اولین حسابی که وارد می‌شود منتقل می‌شوند و هرگز حذف نمی‌شوند.
  function normalizeAccountPhone(value) {
    return String(value || "")
      .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
      .replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
      .replace(/[^0-9]/g, "");
  }

  function accountStorageKey(baseKey, phone) {
    const accountPhone = normalizeAccountPhone(
      phone ?? localStorage.getItem("userPhone") ?? "",
    );
    return accountPhone ? `${baseKey}_${accountPhone}` : `${baseKey}_guest`;
  }

  function readAccountStorage(baseKey, fallback) {
    const phone = normalizeAccountPhone(localStorage.getItem("userPhone"));
    if (!phone) {
      const guestRaw = localStorage.getItem(`${baseKey}_guest`);
      if (guestRaw !== null) {
        try { return JSON.parse(guestRaw); } catch { return fallback; }
      }
      // داده‌های قدیمیِ منتقل‌شده به یک حساب دیگر دیگر به‌عنوان داده مهمان نمایش داده نمی‌شوند.
      if (localStorage.getItem(`legacy_${baseKey}_assigned`) === "true") return fallback;
      return readStorage(baseKey, fallback);
    }

    const scopedKey = accountStorageKey(baseKey, phone);
    const scopedRaw = localStorage.getItem(scopedKey);
    if (scopedRaw !== null) {
      try { return JSON.parse(scopedRaw); } catch { return fallback; }
    }

    const migrationKey = `legacy_${baseKey}_assigned`;
    if (localStorage.getItem(migrationKey) !== "true") {
      const legacyRaw = localStorage.getItem(`${baseKey}_guest`) ?? localStorage.getItem(baseKey);
      if (legacyRaw !== null) {
        try {
          const legacyValue = JSON.parse(legacyRaw);
          try {
            localStorage.setItem(scopedKey, JSON.stringify(legacyValue));
            localStorage.setItem(migrationKey, "true");
          } catch (error) {
            console.warn(`انتقال داده قدیمی ${baseKey} انجام نشد:`, error);
          }
          return legacyValue;
        } catch (_) {
          // داده قدیمی خراب است؛ آن را حذف نمی‌کنیم و مقدار پیش‌فرض می‌دهیم.
        }
      }
      try { localStorage.setItem(migrationKey, "true"); } catch (_) {}
    }
    return fallback;
  }

  function writeAccountStorage(baseKey, value) {
    localStorage.setItem(accountStorageKey(baseKey), JSON.stringify(value));
  }

  function readCustomerAccounts() {
    const value = readStorage("customerAccounts", {});
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }

  function saveCustomerAccount(name, phone) {
    const normalizedPhone = normalizeAccountPhone(phone);
    if (!normalizedPhone) return;
    const accounts = readCustomerAccounts();
    accounts[normalizedPhone] = {
      ...(accounts[normalizedPhone] || {}),
      name: String(name || "مشتری").trim(),
      phone: normalizedPhone,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem("customerAccounts", JSON.stringify(accounts));
  }

  function migrateAccountPhoneData(oldPhoneValue, newPhoneValue, newName) {
    const oldPhone = normalizeAccountPhone(oldPhoneValue);
    const newPhone = normalizeAccountPhone(newPhoneValue);
    if (!oldPhone || !newPhone || oldPhone === newPhone) return;

    ["favorites", "cart", "userAddresses"].forEach((baseKey) => {
      const oldKey = accountStorageKey(baseKey, oldPhone);
      const newKey = accountStorageKey(baseKey, newPhone);
      if (localStorage.getItem(newKey) === null && localStorage.getItem(oldKey) !== null) {
        localStorage.setItem(newKey, localStorage.getItem(oldKey));
      }
    });

    const orders = readStorage("orders", []);
    if (Array.isArray(orders)) {
      let changed = false;
      orders.forEach((order) => {
        const ownerPhone = normalizeAccountPhone(order.accountPhone || order.customerAccount?.phone);
        if (ownerPhone !== oldPhone) return;
        order.accountPhone = newPhone;
        order.accountName = String(newName || order.accountName || "مشتری").trim();
        order.customerAccount = { ...(order.customerAccount || {}), name: order.accountName, phone: newPhone };
        changed = true;
      });
      if (changed) saveOrders(orders);
    }

    ["loyaltyCustomers", "loyaltyHistory", "loyaltyRewardRequests"].forEach((key) => {
      const rows = readStorage(key, []);
      if (!Array.isArray(rows)) return;
      let changed = false;
      rows.forEach((row) => {
        if (normalizeAccountPhone(row.phone) === oldPhone) {
          row.phone = newPhone;
          if (key === "loyaltyCustomers" && newName) row.name = String(newName).trim();
          if (key === "loyaltyRewardRequests" && newName) row.customerName = String(newName).trim();
          changed = true;
        }
      });
      if (changed) localStorage.setItem(key, JSON.stringify(rows));
    });

    const reviewMap = readStorage("productReviews", {});
    if (reviewMap && typeof reviewMap === "object" && !Array.isArray(reviewMap)) {
      let changed = false;
      Object.values(reviewMap).forEach((reviews) => {
        if (!Array.isArray(reviews)) return;
        reviews.forEach((review) => {
          if (normalizeAccountPhone(review.ownerPhone) === oldPhone) {
            review.ownerPhone = newPhone;
            if (newName) review.name = String(newName).trim();
            changed = true;
          }
        });
      });
      if (changed) localStorage.setItem("productReviews", JSON.stringify(reviewMap));
    }

    const supportKey = "olulalbabSupportMessages";
    const messages = readStorage(supportKey, []);
    if (Array.isArray(messages)) {
      let changed = false;
      messages.forEach((message) => {
        if (normalizeAccountPhone(message.phone) === oldPhone || message.userKey === oldPhone) {
          message.phone = newPhone;
          message.userKey = newPhone;
          if (newName) message.name = String(newName).trim();
          changed = true;
        }
      });
      if (changed) localStorage.setItem(supportKey, JSON.stringify(messages));
    }

    const accounts = readCustomerAccounts();
    delete accounts[oldPhone];
    accounts[newPhone] = {
      ...(accounts[newPhone] || {}),
      name: String(newName || accounts[oldPhone]?.name || "مشتری").trim(),
      phone: newPhone,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem("customerAccounts", JSON.stringify(accounts));
  }

  // ترمیم امن حساب فعلی در نسخه‌هایی که فهرست حساب‌ها نداشتند.
  (function migrateCurrentAccountProfile() {
    const phone = normalizeAccountPhone(localStorage.getItem("userPhone"));
    const name = String(localStorage.getItem("userName") || "").trim();
    if (phone && name && !readCustomerAccounts()[phone]) {
      try { saveCustomerAccount(name, phone); } catch (error) {
        console.warn("ثبت فهرست حساب‌های قبلی انجام نشد:", error);
      }
    }
  })();

  function getStoreSettings() {
    return {
      ...DEFAULT_STORE_SETTINGS,
      ...(readStorage("storeSettings", {}) || {}),
    };
  }

  function updateFooterContact() {
    const settings = getStoreSettings();

    const phoneLink = document.getElementById("footerPhone");
    const emailLink = document.getElementById("footerEmail");
    const addressLink = document.getElementById("footerAddress");

    if (phoneLink) {
      const phone = settings.storePhone || "";
      phoneLink.href = phone ? `tel:${phone}` : "#";
      phoneLink.querySelector("span").textContent =
        phone || "شماره تماس ثبت نشده";
    }

    if (emailLink) {
      const email = settings.storeEmail || "";
      emailLink.href = email ? `mailto:${email}` : "#";
      emailLink.querySelector("span").textContent = email || "ایمیل ثبت نشده";
    }

    if (addressLink) {
      const address = settings.storeAddress || "";
      addressLink.href = "#";
      addressLink.querySelector("span").textContent =
        address || "آدرس ثبت نشده";
    }
  }

  updateFooterContact();

  // انتخاب مسیریاب برای آدرس انتشارات؛ لینک‌ها از پنل مدیریت خوانده می‌شوند.
  function installFooterMapChooser() {
    const addressLink = document.getElementById("footerAddress");
    if (!addressLink || addressLink.dataset.mapChooserReady === "true") return;
    addressLink.dataset.mapChooserReady = "true";

    let overlay = document.getElementById("footerMapChooser");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "footerMapChooser";
      overlay.className = "footer-map-overlay";
      overlay.hidden = true;
      overlay.innerHTML = `
        <div class="footer-map-dialog" role="dialog" aria-modal="true" aria-labelledby="footerMapTitle">
          <button type="button" class="footer-map-close" aria-label="بستن پنجره">×</button>
          <h3 id="footerMapTitle">مسیریابی به انتشارات</h3>
          <p class="footer-map-address"></p>
          <div class="footer-map-options">
            <a class="footer-map-option neshan" data-map="neshan" target="_blank" rel="noopener noreferrer">نشان <span>↗</span></a>
            <a class="footer-map-option google" data-map="google" target="_blank" rel="noopener noreferrer">Google Maps <span>↗</span></a>
            <a class="footer-map-option balad" data-map="balad" target="_blank" rel="noopener noreferrer">بلد <span>↗</span></a>
          </div>
          <small class="footer-map-hint">اگر لینکی تنظیم نشده باشد، آن گزینه غیرفعال خواهد بود.</small>
        </div>`;
      document.body.appendChild(overlay);
    }
    const close = () => {
      overlay.hidden = true;
    };
    overlay.querySelector(".footer-map-close").addEventListener("click", close);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) close();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close();
    });
    addressLink.addEventListener("click", (event) => {
      const settings = getStoreSettings();
      const address = String(
        settings.footerAddress || settings.storeAddress || "",
      ).trim();
      if (!address) return;
      event.preventDefault();
      overlay.querySelector(".footer-map-address").textContent = address;
      const links = {
        neshan: settings.footerNeshanUrl || settings.neshanUrl || "",
        google: settings.footerGoogleMapsUrl || settings.googleMapsUrl || "",
        balad: settings.footerBaladUrl || settings.baladUrl || "",
      };
      overlay.querySelectorAll("[data-map]").forEach((link) => {
        const url = String(links[link.dataset.map] || "").trim();
        if (url && /^https?:\/\//i.test(url)) {
          link.href = url;
          link.classList.remove("is-disabled");
          link.removeAttribute("aria-disabled");
          link.tabIndex = 0;
        } else {
          link.removeAttribute("href");
          link.classList.add("is-disabled");
          link.setAttribute("aria-disabled", "true");
          link.tabIndex = -1;
        }
      });
      overlay.hidden = false;
    });
  }
  installFooterMapChooser();

  function applyStoreSettings() {
    const settings = getStoreSettings();

    if (settings.siteTitle) document.title = settings.siteTitle;

    document.querySelectorAll(".store-name").forEach((el) => {
      el.textContent = settings.storeName;
    });

    document.querySelectorAll(".site-description").forEach((el) => {
      el.textContent = settings.siteDescription;
    });

    if (settings.logo) {
      const logo = document.querySelector("#homeBtn img");
      if (logo) {
        logo.src = settings.logo;
        logo.alt = settings.storeName;
      }
    }

    document.querySelectorAll(".store-phone").forEach((el) => {
      el.textContent = settings.storePhone || "";
    });

    document.querySelectorAll(".store-email").forEach((el) => {
      el.textContent = settings.storeEmail || "";
    });

    document.querySelectorAll(".store-phone-box").forEach((el) => {
      el.style.display = settings.showPhone ? "flex" : "none";
    });

    document.querySelectorAll(".store-email-box").forEach((el) => {
      el.style.display = settings.showEmail ? "flex" : "none";
    });

    if (!settings.siteEnabled) {
      showMaintenancePage(settings.maintenanceMessage);
    } else {
      document.getElementById("adminMaintenancePage")?.remove();
    }
  }

  function showMaintenancePage(message) {
    if (document.getElementById("adminMaintenancePage")) return;

    const overlay = document.createElement("div");
    overlay.id = "adminMaintenancePage";

    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "999999",
      background: "#f7faf9",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      textAlign: "center",
      padding: "30px",
      direction: "rtl",
    });

    const box = document.createElement("div");
    Object.assign(box.style, {
      maxWidth: "600px",
      padding: "40px",
      background: "#fff",
      borderRadius: "20px",
      boxShadow: "0 10px 40px rgba(0,0,0,.08)",
    });

    const icon = document.createElement("div");
    icon.textContent = "🛠️";
    icon.style.fontSize = "55px";

    const heading = document.createElement("h1");
    heading.textContent = message;

    const name = document.createElement("p");
    name.textContent = getStoreSettings().storeName;

    box.append(icon, heading, name);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
  }

  applyStoreSettings();

  // =====================================================
  // استان‌ها و شهرهای ایران
  // =====================================================

  const IRAN_CITIES = {
    "آذربایجان شرقی": [
      "تبریز",
      "مراغه",
      "مرند",
      "اهر",
      "میانه",
      "بناب",
      "اسکو",
      "شبستر",
      "سراب",
      "عجب‌شیر",
      "جلفا",
      "کلیبر",
      "بستان‌آباد",
      "ملکان",
      "هشترود",
      "ورزقان",
      "آذرشهر",
      "خسروشاه",
    ],
    "آذربایجان غربی": [
      "ارومیه",
      "خوی",
      "مهاباد",
      "بوکان",
      "میاندوآب",
      "سلماس",
      "نقده",
      "پیرانشهر",
      "ماکو",
      "سردشت",
      "شاهین‌دژ",
      "تکاب",
      "چالدران",
      "اشنویه",
      "شوط",
      "چایپاره",
    ],
    اردبیل: [
      "اردبیل",
      "پارس‌آباد",
      "مشگین‌شهر",
      "خلخال",
      "گرمی",
      "بیله‌سوار",
      "نمین",
      "نیر",
      "کوثر",
      "سرعین",
      "اصلاندوز",
    ],
    اصفهان: [
      "اصفهان",
      "کاشان",
      "خمینی‌شهر",
      "نجف‌آباد",
      "شاهین‌شهر",
      "فولادشهر",
      "زرین‌شهر",
      "شهرضا",
      "مبارکه",
      "گلپایگان",
      "خوانسار",
      "نطنز",
      "اردستان",
      "سمیرم",
      "فریدون‌شهر",
      "داران",
      "دهاقان",
      "آران و بیدگل",
      "بهارستان",
      "تیران",
      "فلاورجان",
      "لنجان",
    ],
    البرز: [
      "کرج",
      "فردیس",
      "نظرآباد",
      "هشتگرد",
      "محمدشهر",
      "ماهدشت",
      "اشتهارد",
      "طالقان",
      "چهارباغ",
      "کمال‌شهر",
      "گرمدره",
      "مشکین‌دشت",
    ],
    ایلام: [
      "ایلام",
      "دهلران",
      "آبدانان",
      "ایوان",
      "دره‌شهر",
      "مهران",
      "سرابله",
      "بدره",
      "چوار",
      "ملکشاهی",
      "موسیان",
    ],
    بوشهر: [
      "بوشهر",
      "برازجان",
      "گناوه",
      "کنگان",
      "عسلویه",
      "جم",
      "خورموج",
      "دیر",
      "دیلم",
      "اهرم",
      "دلوار",
      "آب‌پخش",
      "بندر ریگ",
    ],
    تهران: [
      "تهران",
      "اسلامشهر",
      "شهریار",
      "قدس",
      "ملارد",
      "پاکدشت",
      "ورامین",
      "قرچک",
      "رباط‌کریم",
      "دماوند",
      "پردیس",
      "اندیشه",
      "ری",
      "شمیرانات",
      "بومهن",
      "رودهن",
      "فشم",
      "فیروزکوه",
      "پیشوا",
      "چهاردانگه",
      "بهارستان",
    ],
    "چهارمحال و بختیاری": [
      "شهرکرد",
      "بروجن",
      "فارسان",
      "لردگان",
      "فرخ‌شهر",
      "اردل",
      "سامان",
      "بن",
      "کیان",
      "هفشجان",
      "گندمان",
      "کوهرنگ",
    ],
    "خراسان جنوبی": [
      "بیرجند",
      "قائن",
      "فردوس",
      "طبس",
      "نهبندان",
      "سرایان",
      "سربیشه",
      "درمیان",
      "خوسف",
      "بشرویه",
      "زیرکوه",
    ],
    "خراسان رضوی": [
      "مشهد",
      "نیشابور",
      "سبزوار",
      "تربت حیدریه",
      "کاشمر",
      "قوچان",
      "تربت جام",
      "خواف",
      "تایباد",
      "چناران",
      "گناباد",
      "سرخس",
      "فریمان",
      "درگز",
      "بردسکن",
      "طرقبه",
      "شاندیز",
      "فیروزه",
      "رشتخوار",
      "زاوه",
      "باخرز",
      "کلات",
    ],
    "خراسان شمالی": [
      "بجنورد",
      "شیروان",
      "اسفراین",
      "آشخانه",
      "جاجرم",
      "فاروج",
      "گرمه",
      "راز",
      "صفی‌آباد",
    ],
    خوزستان: [
      "اهواز",
      "دزفول",
      "آبادان",
      "خرمشهر",
      "بندر ماهشهر",
      "اندیمشک",
      "بهبهان",
      "ایذه",
      "شوشتر",
      "شوش",
      "مسجدسلیمان",
      "رامهرمز",
      "شادگان",
      "سوسنگرد",
      "هویزه",
      "باغملک",
      "هفتکل",
      "لالی",
      "گتوند",
      "امیدیه",
      "آغاجاری",
      "حمیدیه",
      "رامشیر",
      "هندیجان",
    ],
    زنجان: [
      "زنجان",
      "ابهر",
      "خرمدره",
      "قیدار",
      "طارم",
      "ماهنشان",
      "سلطانیه",
      "آب‌بر",
      "زرین‌آباد",
    ],
    سمنان: [
      "سمنان",
      "شاهرود",
      "دامغان",
      "گرمسار",
      "مهدی‌شهر",
      "ایوانکی",
      "سرخه",
      "آرادان",
      "میامی",
    ],
    "سیستان و بلوچستان": [
      "زاهدان",
      "زابل",
      "چابهار",
      "ایرانشهر",
      "سراوان",
      "خاش",
      "کنارک",
      "نیک‌شهر",
      "راسک",
      "میرجاوه",
      "زهک",
      "هیرمند",
      "قصرقند",
      "فنوج",
      "بمپور",
      "سرباز",
      "سیب و سوران",
      "دشتیاری",
    ],
    فارس: [
      "شیراز",
      "مرودشت",
      "کازرون",
      "جهرم",
      "فسا",
      "لار",
      "داراب",
      "فیروزآباد",
      "اقلید",
      "آباده",
      "نی‌ریز",
      "استهبان",
      "سپیدان",
      "ممسنی",
      "لامرد",
      "گراش",
      "زرین‌دشت",
      "قیر",
      "خنج",
      "خرامه",
      "سروستان",
      "فراشبند",
    ],
    قزوین: [
      "قزوین",
      "تاکستان",
      "الوند",
      "آبیک",
      "بوئین‌زهرا",
      "محمدیه",
      "اقبالیه",
      "آوج",
      "دانسفهان",
    ],
    قم: ["قم", "جعفریه", "دستجرد", "کهک", "سلفچگان", "قنوات"],
    کردستان: [
      "سنندج",
      "سقز",
      "مریوان",
      "بانه",
      "قروه",
      "بیجار",
      "کامیاران",
      "دیواندره",
      "دهگلان",
      "سروآباد",
      "موچش",
    ],
    کرمان: [
      "کرمان",
      "رفسنجان",
      "سیرجان",
      "جیرفت",
      "بم",
      "زرند",
      "کهنوج",
      "شهربابک",
      "بافت",
      "بردسیر",
      "عنبرآباد",
      "راور",
      "منوجان",
      "قلعه‌گنج",
      "ریگان",
      "فهرج",
      "نرماشیر",
      "ارزوئیه",
      "رودبار جنوب",
    ],
    کرمانشاه: [
      "کرمانشاه",
      "اسلام‌آباد غرب",
      "پاوه",
      "کنگاور",
      "جوانرود",
      "هرسین",
      "سنقر",
      "سرپل ذهاب",
      "قصر شیرین",
      "گیلانغرب",
      "صحنه",
      "روانسر",
      "ثلاث باباجانی",
      "دالاهو",
    ],
    "کهگیلویه و بویراحمد": [
      "یاسوج",
      "گچساران",
      "دهدشت",
      "دوگنبدان",
      "لیکک",
      "سی‌سخت",
      "چرام",
      "لنده",
      "باشت",
      "دیشموک",
    ],
    گلستان: [
      "گرگان",
      "گنبد کاووس",
      "علی‌آباد کتول",
      "آق‌قلا",
      "بندر ترکمن",
      "کردکوی",
      "مینودشت",
      "کلاله",
      "آزادشهر",
      "رامیان",
      "گالیکش",
      "بندر گز",
      "گمیشان",
      "مراوه‌تپه",
    ],
    گیلان: [
      "رشت",
      "بندر انزلی",
      "لاهیجان",
      "لنگرود",
      "آستارا",
      "تالش",
      "رودسر",
      "صومعه‌سرا",
      "فومن",
      "آستانه اشرفیه",
      "رودبار",
      "ماسال",
      "شفت",
      "املش",
      "سیاهکل",
      "خمام",
    ],
    لرستان: [
      "خرم‌آباد",
      "بروجرد",
      "دورود",
      "الیگودرز",
      "ازنا",
      "کوهدشت",
      "نورآباد",
      "الشتر",
      "پلدختر",
      "چگنی",
      "دوراهان",
    ],
    مازندران: [
      "ساری",
      "بابل",
      "آمل",
      "قائم‌شهر",
      "بهشهر",
      "نوشهر",
      "چالوس",
      "تنکابن",
      "بابلسر",
      "رامسر",
      "نکا",
      "جویبار",
      "فریدون‌کنار",
      "محمودآباد",
      "نور",
      "کلاردشت",
      "سوادکوه",
      "زیرآب",
      "گلوگاه",
      "عباس‌آباد",
      "سلمان‌شهر",
    ],
    مرکزی: [
      "اراک",
      "ساوه",
      "خمین",
      "محلات",
      "دلیجان",
      "شازند",
      "تفرش",
      "آشتیان",
      "کمیجان",
      "مأمونیه",
      "خنداب",
      "زرندیه",
    ],
    هرمزگان: [
      "بندرعباس",
      "میناب",
      "قشم",
      "کیش",
      "بندر لنگه",
      "حاجی‌آباد",
      "رودان",
      "جاسک",
      "پارسیان",
      "بستک",
      "خمیر",
      "سیریک",
      "ابوموسی",
    ],
    همدان: [
      "همدان",
      "ملایر",
      "نهاوند",
      "تویسرکان",
      "اسدآباد",
      "کبودرآهنگ",
      "رزن",
      "بهار",
      "فامنین",
      "لالجین",
    ],
    یزد: [
      "یزد",
      "میبد",
      "اردکان",
      "بافق",
      "مهریز",
      "ابرکوه",
      "تفت",
      "اشکذر",
      "هرات",
      "مروست",
    ],
  };

  const IRAN_PROVINCES = Object.keys(IRAN_CITIES);

  function populateProvinceSelect(select, selectedValue) {
    if (!select) return;

    select.innerHTML =
      '<option value="">انتخاب استان</option>' +
      IRAN_PROVINCES.map(function (province) {
        return `<option value="${escapeHTML(province)}">${escapeHTML(province)}</option>`;
      }).join("");

    if (selectedValue && IRAN_PROVINCES.includes(selectedValue)) {
      select.value = selectedValue;
    }
  }

  function populateCitySelect(select, province, selectedCity) {
    if (!select) return;

    const cities = IRAN_CITIES[province] || [];

    select.innerHTML =
      '<option value="">انتخاب شهر</option>' +
      cities
        .map(function (city) {
          return `<option value="${escapeHTML(city)}">${escapeHTML(city)}</option>`;
        })
        .join("");

    // فعال‌کردن شهر فقط وقتی استان انتخاب شده و شهر موجود است
    select.disabled = !province || cities.length === 0;

    if (province && cities.length === 0) {
      select.innerHTML =
        '<option value="">شهری برای این استان پیدا نشد</option>';
    }

    if (selectedCity && cities.includes(selectedCity)) {
      select.value = selectedCity;
    }
  }

  // فهرست انتخابی جست‌وجودار استان و شهر؛ مقدار اصلی در select حفظ می‌شود.
  function enhanceCheckoutSearchSelect(select, placeholder) {
    if (!select || select.dataset.searchEnhanced === "1") return () => {};
    select.dataset.searchEnhanced = "1";
    select.classList.add("checkout-search-native");

    const wrapper = document.createElement("div");
    wrapper.className = "checkout-search-select";
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "checkout-search-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    const triggerText = document.createElement("span");
    const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chevron.classList.add("checkout-search-chevron");
    chevron.setAttribute("viewBox", "0 0 24 24");
    chevron.setAttribute("width", "18");
    chevron.setAttribute("height", "18");
    chevron.setAttribute("fill", "none");
    chevron.setAttribute("stroke", "currentColor");
    chevron.setAttribute("stroke-width", "2");
    chevron.setAttribute("stroke-linecap", "round");
    chevron.setAttribute("stroke-linejoin", "round");
    chevron.setAttribute("aria-hidden", "true");
    const chevronPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    chevronPath.setAttribute("d", "m6 9 6 6 6-6");
    chevron.appendChild(chevronPath);
    trigger.append(triggerText, chevron);

    const panel = document.createElement("div");
    panel.className = "checkout-search-panel";
    panel.hidden = true;
    const searchWrap = document.createElement("div");
    searchWrap.className = "checkout-search-input-wrap";
    const searchIcon = document.createElement("span");
    searchIcon.textContent = "⌕";
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = `جست‌وجوی ${placeholder}...`;
    search.autocomplete = "off";
    searchWrap.append(searchIcon, search);
    const optionsBox = document.createElement("div");
    optionsBox.className = "checkout-search-options";
    optionsBox.setAttribute("role", "listbox");
    panel.append(searchWrap, optionsBox);
    select.insertAdjacentElement("afterend", wrapper);
    wrapper.append(trigger, panel);

    function close() {
      panel.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      wrapper.classList.remove("is-open");
    }
    function renderOptions() {
      const query = search.value.trim().toLocaleLowerCase("fa-IR");
      const options = Array.from(select.options).filter((option) => option.value && option.textContent.toLocaleLowerCase("fa-IR").includes(query));
      optionsBox.innerHTML = "";
      if (!options.length) {
        const empty = document.createElement("div");
        empty.className = "checkout-search-empty";
        empty.textContent = "موردی پیدا نشد";
        optionsBox.append(empty);
        return;
      }
      options.forEach((option) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "checkout-search-option" + (option.value === select.value ? " is-selected" : "");
        item.textContent = option.textContent;
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", option.value === select.value ? "true" : "false");
        item.addEventListener("click", () => {
          select.value = option.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          refresh();
          close();
        });
        optionsBox.append(item);
      });
    }
    function refresh() {
      const selected = select.options[select.selectedIndex];
      triggerText.textContent = selected && selected.value ? selected.textContent : placeholder;
      trigger.classList.toggle("is-placeholder", !select.value);
      trigger.disabled = select.disabled;
      wrapper.classList.toggle("is-disabled", select.disabled);
      wrapper.classList.toggle("has-error", select.classList.contains("checkout-input-invalid"));
      renderOptions();
    }
    trigger.addEventListener("click", () => {
      if (select.disabled) return;
      const opening = panel.hidden;
      panel.hidden = !opening;
      trigger.setAttribute("aria-expanded", opening ? "true" : "false");
      wrapper.classList.toggle("is-open", opening);
      if (opening) {
        search.value = "";
        renderOptions();
        requestAnimationFrame(() => search.focus());
      }
    });
    search.addEventListener("input", renderOptions);
    search.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { close(); trigger.focus(); }
    });
    select.addEventListener("change", refresh);
    refresh();
    return refresh;
  }

  function makeSelect(element, id, placeholder) {
    if (!element || element.tagName === "SELECT") return element;

    const select = document.createElement("select");
    select.id = id;
    select.name = element.name || id;
    select.className = element.className;
    select.required = element.required;
    select.setAttribute("aria-label", placeholder);
    element.replaceWith(select);

    return select;
  }

  // =====================================================
  // محصولات
  // =====================================================

  const products = [
    {
      id: 1,
      name: "القراءة الراشدة",
      category: "کتاب",
      price: 350000,
      image: "qratrashde.jpg",
      icon: "📖",
      description: "کتاب القراءة الراشدة با چاپ باکیفیت",
    },
    {
      id: 2,
      name: "قلم هوشمند قرآنی",
      category: "محصولات قرآنی",
      price: 890000,
      image: "",
      icon: "🖊️",
      description: "قلم هوشمند آموزشی قرآن",
    },
    {
      id: 3,
      name: "صلوات‌شمار",
      category: "صلوات‌شمار",
      price: 180000,
      image: "",
      icon: "📿",
      description: "مناسب ذکر و شمارش صلوات",
    },
    {
      id: 4,
      name: "تسبیح",
      category: "تسبیح",
      price: 150000,
      image: "",
      icon: "📿",
      description: "تسبیح باکیفیت",
    },
    {
      id: 5,
      name: "مسواک سنتی",
      category: "مسواک سنتی",
      price: 120000,
      image: "",
      icon: "🪥",
      description: "مسواک سنتی",
    },
    {
      id: 6,
      name: "کتاب منتخب",
      category: "کتاب",
      price: 250000,
      image: "",
      icon: "📚",
      description: "کتاب منتخب کتاب رحمانی",
    },
  ];

  const adminProductsManaged =
    localStorage.getItem("adminProductsManaged") === "true";
  const adminProducts = readStorage("adminProducts", []);

  function normalizeAdminProduct(product) {
    return {
      id: product.id,
      name: product.name || "محصول بدون نام",
      category: product.category || "محصولات فرهنگی",
      price: Number(product.price) || 0,
      originalPrice: Number(product.originalPrice) > Number(product.price)
        ? Number(product.originalPrice)
        : 0,
      discountPercent: Math.max(0, Math.min(100, Number(product.discountPercent) || 0)),
      image:
        product.image ||
        (Array.isArray(product.images) ? product.images[0] : "") ||
        "",
      images: Array.isArray(product.images)
        ? product.images.filter(Boolean)
        : product.image
          ? [product.image]
          : [],
      icon: product.icon || "📦",
      description: product.description || "محصول کتاب رحمانی",
      // حفظ ویژگی‌ها هنگام تبدیل داده‌های پنل به محصولات قابل نمایش
      features: Array.isArray(product.features)
        ? product.features.map((feature) => String(feature || "").trim()).filter(Boolean)
        : String(product.features || "").split(/\\r?\\n/).map((feature) => feature.trim()).filter(Boolean),
      featuresHtml: String(product.featuresHtml || ""),
      stock: Number(
        product.stock ?? readStorage("productInventory", {})[product.id] ?? 0,
      ),
      status: product.status || "active",
      isNew: product.isNew || "no",
      isCurriculumBook: product.isCurriculumBook === true || product.isCurriculumBook === "yes" || product.isCurriculumBook === "true",
      curriculumAudience: product.curriculumAudience || "",
      curriculumYear: product.curriculumYear || "",
      isDemoCurriculumBook: product.isDemoCurriculumBook === true || product.isDemoCurriculumBook === "yes" || product.isDemoCurriculumBook === "true",
      publisherId: product.publisherId || "",
      publisherName: product.publisherName || product.publisher || "",
      publisher: product.publisherName || product.publisher || "کتاب رحمانی",
      publisherIntro: product.publisherIntro || "",
      author: product.author || "",
      translator: product.translator || "",
      year: product.year || product.publishYear || "",
      publishYear: product.year || product.publishYear || "",
      coverType: product.coverType || product.cover || "",
      cover: product.coverType || product.cover || "",
      pages: product.pages ?? product.pageCount ?? "",
      pageCount: product.pages ?? product.pageCount ?? "",
      language: String(product.language ?? product.bookLanguage ?? "").trim(),
      bookLanguage: String(product.language ?? product.bookLanguage ?? "").trim(),
      isbn: product.isbn || product.ISBN || "",
      ISBN: product.isbn || product.ISBN || "",
      yearMade: product.yearMade || "",
      cut: product.cut || "",
      size: product.size || "",
      isBestSeller:
        product.isBestSeller === true ||
        product.isBestSeller === "yes" ||
        product.isBestSeller === "true",
      isSpecialOffer:
        product.isSpecialOffer === true ||
        product.isSpecialOffer === "yes" ||
        product.isSpecialOffer === "true",
      salesCount: Number(product.salesCount) || 0,
    };
  }

  if (adminProductsManaged && Array.isArray(adminProducts)) {
    products.splice(
      0,
      products.length,
      ...adminProducts.map(normalizeAdminProduct),
    );
  } else if (Array.isArray(adminProducts)) {
    adminProducts.forEach(function (product) {
      if (!product || product.id == null) return;
      const index = products.findIndex(
        (item) => String(item.id) === String(product.id),
      );
      if (index >= 0)
        products[index] = {
          ...products[index],
          ...normalizeAdminProduct(product),
        };
      else products.push(normalizeAdminProduct(product));
    });
  }

  // =====================================================
  // عناصر صفحه
  // =====================================================

  const productGrid = document.getElementById("productGrid");
  const searchInput =
    document.getElementById("searchInput") ||
    document.querySelector(".search-box input");

  const loginBtn = document.getElementById("loginBtn");
  const profileBtn = document.getElementById("profileBtn");
  const profileName = document.getElementById("profileName");
  const cartBtn =
    document.getElementById("cartBtn") || document.querySelector(".cart-btn");
  const cartCount = document.getElementById("cartCount");

  const loginModal = document.getElementById("loginModal");
  const cartModal = document.getElementById("cartModal");
  const productModal = document.getElementById("productModal");
  const profileModal = document.getElementById("profileModal");
  const orderInfoModal = document.getElementById("orderInfoModal");

  // حساب کاربری به‌صورت صفحه مستقل بین هدر و محتوای اصلی قرار می‌گیرد.
  // عناصر داخلی حساب دست‌نخورده می‌مانند تا قابلیت‌های قبلی حفظ شوند.
  const siteHeader = document.querySelector(".header");
  let checkoutModalPlaceholder = null;
  if (profileModal && siteHeader && siteHeader.nextElementSibling !== profileModal) {
    document.body.insertBefore(profileModal, siteHeader.nextSibling);
  }

  // صفحه مشاهده محصول نیز مانند حساب کاربری، بین هدر و محتوای اصلی قرار می‌گیرد.
  // انتقال خودِ مودال باعث می‌شود در صفحه اصلی، همه محصولات و جست‌وجو رفتار یکسانی داشته باشد.
  if (productModal && siteHeader && siteHeader.nextElementSibling !== productModal) {
    document.body.insertBefore(productModal, siteHeader.nextSibling);
  }

  const profileUserName = document.getElementById("profileUserName");
  const profileUserPhone = document.getElementById("profileUserPhone");

  // بستن نمایشگر تمام‌صفحهٔ تصویر با کلید Escape.
  if (!document.documentElement.dataset.detailViewerEscapeReady) {
    document.documentElement.dataset.detailViewerEscapeReady = "true";
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const viewer = document.getElementById("detailImageViewer");
      if (viewer?.classList.contains("show")) {
        viewer.classList.remove("show");
        document.body.classList.remove("detail-image-viewer-open");
      }
    });
  }

  // =====================================================
  // توابع کمکی
  // =====================================================

  function formatPrice(price) {
    return Number(price || 0).toLocaleString("fa-IR");
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[character];
    });
  }



  function sanitizeProductFeaturesHTML(html) {
    const template = document.createElement("template");
    template.innerHTML = String(html || "");
    const allowedTags = new Set(["P", "DIV", "BR", "SPAN", "STRONG", "B", "EM", "I", "U", "UL", "OL", "LI"]);
    const allowedStyles = new Set(["color", "background-color", "font-size", "font-weight", "font-style", "text-decoration", "text-align"]);
    const cleanNode = (node) => {
      [...node.childNodes].forEach((child) => {
        if (child.nodeType === Node.ELEMENT_NODE) {
          if (child.tagName === "FONT") {
            const span = document.createElement("span");
            const legacyColor = child.getAttribute("color");
            if (legacyColor && /^#[0-9a-f]{3,8}$/i.test(legacyColor)) span.style.color = legacyColor;
            while (child.firstChild) span.appendChild(child.firstChild);
            child.replaceWith(span);
            cleanNode(span);
            return;
          }
          if (!allowedTags.has(child.tagName)) {
            child.replaceWith(document.createTextNode(child.textContent || ""));
            return;
          }
          [...child.attributes].forEach((attribute) => {
            if (attribute.name !== "style") child.removeAttribute(attribute.name);
          });
          if (child.hasAttribute("style")) {
            const declarations = [...child.style];
            declarations.forEach((property) => {
              const value = child.style.getPropertyValue(property).trim();
              if (!allowedStyles.has(property) || /url\s*\(|expression|javascript/i.test(value)) {
                child.style.removeProperty(property);
              }
            });
            if (!child.getAttribute("style").trim()) child.removeAttribute("style");
          }
          cleanNode(child);
        } else if (child.nodeType !== Node.TEXT_NODE) {
          child.remove();
        }
      });
    };
    cleanNode(template.content);
    return template.innerHTML;
  }

  // اعلان‌های یکپارچهٔ سایت؛ جایگزین هشدارهای بومی مرورگر در بخش حساب کاربری.
  function showAccountNotice(message, type = "success") {
    let host = document.getElementById("rahmaniNoticeHost");
    if (!host) {
      host = document.createElement("div");
      host.id = "rahmaniNoticeHost";
      host.className = "rahmani-notice-host";
      host.setAttribute("aria-live", "polite");
      host.setAttribute("aria-atomic", "true");
      document.body.appendChild(host);
    }
    const notice = document.createElement("div");
    notice.className = `rahmani-notice rahmani-notice-${type}`;
    const symbol = type === "error" ? "!" : type === "warning" ? "؟" : "✓";
    notice.innerHTML = `<span class="rahmani-notice-icon" aria-hidden="true">${symbol}</span><span class="rahmani-notice-message"></span><button type="button" class="rahmani-notice-close" aria-label="بستن">×</button>`;
    notice.querySelector(".rahmani-notice-message").textContent = message;
    notice.querySelector(".rahmani-notice-close").addEventListener("click", () => notice.remove());
    host.appendChild(notice);
    requestAnimationFrame(() => notice.classList.add("is-visible"));
    window.setTimeout(() => {
      notice.classList.remove("is-visible");
      window.setTimeout(() => notice.remove(), 220);
    }, 3600);
  }

  function showAccountConfirm(message, onConfirm, acceptLabel = "بله، مطمئنم") {
    let overlay = document.getElementById("rahmaniConfirmOverlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "rahmaniConfirmOverlay";
      overlay.className = "rahmani-confirm-overlay";
      overlay.innerHTML = `<section class="rahmani-confirm-box" role="dialog" aria-modal="true" aria-labelledby="rahmaniConfirmTitle"><span class="rahmani-confirm-mark" aria-hidden="true">؟</span><h3 id="rahmaniConfirmTitle">تأیید درخواست</h3><p class="rahmani-confirm-message"></p><div class="rahmani-confirm-actions"><button type="button" class="rahmani-confirm-cancel">انصراف</button><button type="button" class="rahmani-confirm-accept">بله، مطمئنم</button></div></section>`;
      document.body.appendChild(overlay);
      const close = () => overlay.classList.remove("is-visible");
      overlay.querySelector(".rahmani-confirm-cancel").addEventListener("click", close);
      overlay.addEventListener("click", event => { if (event.target === overlay) close(); });
      overlay.addEventListener("keydown", event => { if (event.key === "Escape") close(); });
    }
    overlay.querySelector(".rahmani-confirm-message").textContent = message;
    const accept = overlay.querySelector(".rahmani-confirm-accept");
    accept.textContent = acceptLabel;
    accept.onclick = () => {
      overlay.classList.remove("is-visible");
      onConfirm();
    };
    requestAnimationFrame(() => overlay.classList.add("is-visible"));
    accept.focus({ preventScroll: true });
  }

  // صفحات تمام‌صفحه به‌صورت پشته‌ای مدیریت می‌شوند؛ صفحه جدید روی قبلی
  // قرار می‌گیرد و Back دقیقاً به صفحه قبلی همین پشته برمی‌گردد.
  const browserPageModals = [
    { modal: profileModal, key: "account", bodyClass: "account-page-mode" },
    { modal: productModal, key: "product", bodyClass: "product-page-mode" },
    { modal: orderInfoModal, key: "checkout", bodyClass: "checkout-page-mode" },
  ];
  const browserPageStateKey = "__rahmaniFullPage";
  const browserPageStackKey = "__rahmaniFullPageStack";

  function getBrowserPageEntry(modal) {
    return browserPageModals.find((entry) => entry.modal === modal);
  }

  function getBrowserPageStack(state = window.history.state) {
    if (Array.isArray(state?.[browserPageStackKey])) return state[browserPageStackKey];
    const legacyKey = state?.[browserPageStateKey];
    return legacyKey ? [legacyKey] : [];
  }

  function renderBrowserPageStack(stack, scrollToTop = false) {
    const safeStack = Array.isArray(stack) ? stack : [];
    const activeKey = safeStack.length ? safeStack[safeStack.length - 1] : null;

    browserPageModals.forEach((entry) => {
      const visible = entry.key === activeKey;
      if (!entry.modal) return;
      entry.modal.classList.toggle("show", visible);
      document.body.classList.toggle(entry.bodyClass, visible);
    });

    // فرم سفارش فقط وقتی از کل پشته خارج شده باشد به جای اولیه‌اش برمی‌گردد.
    if (!safeStack.includes("checkout") && checkoutModalPlaceholder?.parentNode && orderInfoModal) {
      orderInfoModal.classList.remove("show");
      document.body.classList.remove("checkout-page-mode");
      checkoutModalPlaceholder.parentNode.insertBefore(orderInfoModal, checkoutModalPlaceholder);
      checkoutModalPlaceholder.remove();
      checkoutModalPlaceholder = null;
    }

    if (scrollToTop && activeKey) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  function openModal(modal, fromBrowserHistory = false) {
    if (!modal) return;
    const pageEntry = getBrowserPageEntry(modal);
    if (pageEntry) {
      if (fromBrowserHistory) {
        renderBrowserPageStack(getBrowserPageStack(), true);
        return;
      }

      const currentStack = getBrowserPageStack();
      const nextStack = currentStack[currentStack.length - 1] === pageEntry.key
        ? currentStack
        : [...currentStack, pageEntry.key];

      if (nextStack !== currentStack) {
        window.history.pushState(
          {
            ...(window.history.state || {}),
            [browserPageStateKey]: pageEntry.key,
            [browserPageStackKey]: nextStack,
          },
          "",
          window.location.href,
        );
      }
      renderBrowserPageStack(nextStack, true);
      return;
    }
    modal.classList.add("show");
  }

  function closeModal(modal, fromBrowserHistory = false) {
    if (!modal) return;
    const pageEntry = getBrowserPageEntry(modal);
    if (pageEntry) {
      if (!fromBrowserHistory && window.history.state?.[browserPageStateKey] === pageEntry.key) {
        window.history.back();
      } else {
        const currentStack = getBrowserPageStack();
        const nextStack = currentStack.filter((key) => key !== pageEntry.key);
        renderBrowserPageStack(nextStack);
      }
    } else {
      modal.classList.remove("show");
    }
    if (modal === orderInfoModal) {
      const stack = getBrowserPageStack();
      if (!stack.includes("checkout") && checkoutModalPlaceholder?.parentNode) {
        checkoutModalPlaceholder.parentNode.insertBefore(modal, checkoutModalPlaceholder);
        checkoutModalPlaceholder.remove();
        checkoutModalPlaceholder = null;
      }
    }
  }

  window.addEventListener("popstate", function (event) {
    // هر ورودی تاریخچه، وضعیت کامل پشته را نگه می‌دارد؛ فقط آخرین صفحه نمایش داده می‌شود.
    const targetStack = getBrowserPageStack(event.state);
    renderBrowserPageStack(targetStack, targetStack.length > 0);
  });

  // لینک‌های هدر (لوگو و منوی سایت) از صفحه حساب به فروشگاه برمی‌گردند.
  if (siteHeader) {
    siteHeader.addEventListener("click", function (event) {
      const navigationLink = event.target.closest('a[href^="#"]');
      if (navigationLink && document.body.classList.contains("account-page-mode")) {
        closeModal(profileModal);
      }
      if (navigationLink && document.body.classList.contains("product-page-mode")) {
        closeModal(productModal);
      }
    });
  }

  // رویداد اختصاصی دکمهٔ ادامهٔ سفارش؛ مستقل از رویدادهای عمومی صفحه.
  if (cartModal) {
    cartModal.addEventListener("click", function (event) {
      const button = event.target instanceof Element ? event.target.closest("#checkoutBtn") : null;
      if (!button || button.disabled) return;
      event.preventDefault();
      closeModal(cartModal);
      openOrderInfo();
    });
  }
  // =====================================================
  // دریافت لینک اختصاصی محصول
  // =====================================================

  function createProductLink(product) {
    const url = new URL(window.location.href);

    url.searchParams.set("product", String(product.id));
    url.hash = "";

    return url.href;
  }

  // اعلان داخلی و هماهنگ با ظاهر سایت برای پیام‌های بخش محصولات
  let productNoticeTimer = null;
  function showProductNotice(message, type = "info") {
    let notice = document.getElementById("productActionNotice");
    if (!notice) {
      notice = document.createElement("div");
      notice.id = "productActionNotice";
      notice.className = "product-action-notice";
      notice.setAttribute("role", "status");
      notice.setAttribute("aria-live", "polite");
      document.body.appendChild(notice);
    }
    notice.className = `product-action-notice is-${type}`;
    notice.textContent = String(message || "");
    requestAnimationFrame(() => notice.classList.add("is-visible"));
    window.clearTimeout(productNoticeTimer);
    productNoticeTimer = window.setTimeout(() => {
      notice.classList.remove("is-visible");
    }, 3200);
  }

  function showProductLink(id) {
    const product = products.find((item) => String(item.id) === String(id));

    if (!product) {
      showProductNotice("محصول موردنظر پیدا نشد.", "warning");
      return;
    }

    const link = createProductLink(product);

    let modal = document.getElementById("productLinkModal");

    if (!modal) {
      modal = document.createElement("div");
      modal.id = "productLinkModal";
      modal.className = "modal";

      modal.innerHTML = `
      <div class="modal-box" dir="rtl">
        <button class="close-modal" data-close="productLinkModal"
          type="button">×</button>

        <h2>دریافت لینک محصول</h2>
        <p class="modal-text" id="productLinkName"></p>

        <input
          id="productLinkInput"
          type="text"
          readonly
          dir="ltr"
          aria-label="لینک اختصاصی محصول"
          style="width:100%;box-sizing:border-box;padding:12px;
          border:1px solid #d9e2e0;border-radius:10px;margin:12px 0 6px;"
        >

        <p id="productLinkFeedback" class="product-link-feedback"
          role="status" aria-live="polite" hidden></p>

        <button
          type="button"
          id="copyProductLinkBtn"
          class="checkout-btn"
        >کپی لینک</button>
      </div>
    `;

      document.body.appendChild(modal);
    }

    document.getElementById("productLinkName").textContent = product.name;

    document.getElementById("productLinkInput").value = link;

    openModal(modal);
  }

  function addCheckoutStyles() {
    if (document.getElementById("checkoutDynamicStyles")) return;

    const style = document.createElement("style");
    style.id = "checkoutDynamicStyles";
    style.textContent = `
      .checkout-steps{display:flex;gap:8px;margin:20px 0;direction:rtl}
      .checkout-step{flex:1;text-align:center;padding:10px 5px;border-radius:10px;background:#eef3f2;color:#65716f;font-size:13px}
      .checkout-step.active{background:#18a7a0;color:white;font-weight:bold}
      .checkout-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      .checkout-field{display:flex;flex-direction:column;gap:6px;min-width:0}
      .checkout-field.full{grid-column:1/-1}
      .checkout-field label{font-size:13px;font-weight:600}
      .checkout-field input,.checkout-field select,.checkout-field textarea{width:100%;box-sizing:border-box;padding:12px;border:1px solid #d9e2e0;border-radius:10px;font:inherit;background:#fff;color:#222}
      .checkout-field textarea{min-height:85px;resize:vertical}
      .checkout-actions{display:flex;gap:10px;margin-top:20px}
      .checkout-actions button{flex:1;padding:12px;border:0;border-radius:10px;cursor:pointer;font:inherit}
      .checkout-primary{background:#18a7a0;color:white}
      .checkout-secondary{background:#eef3f2;color:#263330}
      .checkout-shipping-heading{font-size:20px;font-weight:800;margin:8px 0 4px;color:#172b38}
      .checkout-shipping-intro{font-size:13px;color:#74828b;margin:0 0 16px;line-height:1.9}
      .checkout-shipping-option{direction:ltr;display:grid;grid-template-columns:34px minmax(190px,1fr) 128px 104px;align-items:center;gap:16px;border:1px solid #e0e8e9;border-radius:15px;padding:17px 18px;margin:12px 0;background:#fff;cursor:pointer;transition:border-color .18s,background .18s,box-shadow .18s;min-height:132px;box-sizing:border-box}
      .checkout-shipping-option:hover{border-color:#8acdc8}
      .checkout-shipping-option:has(input:checked){border:2px solid #18b8aa;background:#f5fcfb;box-shadow:0 3px 14px rgba(24,167,160,.08);padding:16px 17px}
      .checkout-shipping-option>input{appearance:none;-webkit-appearance:none;box-sizing:border-box!important;width:28px!important;height:28px!important;min-width:28px!important;min-height:28px!important;border:2px solid #aebdc5!important;border-radius:50%!important;margin:0!important;padding:0!important;display:block!important;position:relative;inset:auto;justify-self:center;align-self:center;flex:none;transform:none;cursor:pointer;background:#fff!important;box-shadow:none!important}
      .checkout-shipping-option>input:checked{border:2px solid #078f91!important;background:#fff!important}
      .checkout-shipping-option>input:checked:before{content:"";display:block;position:absolute;width:14px;height:14px;border-radius:50%;background:#078f91;top:5px;left:5px}
      .checkout-shipping-option-content{direction:rtl;text-align:right;min-width:0;display:flex;flex-direction:column;gap:7px}
      .checkout-shipping-title{font-size:17px;color:#172b38;font-weight:800}
      .checkout-shipping-description{font-size:13px;color:#74828b;line-height:1.7}
      .checkout-shipping-features{display:flex;flex-direction:column;gap:5px;margin-top:3px;color:#596b76;font-size:12px;line-height:1.7}
      .checkout-shipping-features span:before{content:"✓";color:#426a7c;font-weight:800;margin-left:8px}
      .checkout-shipping-pricebox{direction:rtl;text-align:center;color:#128b8b}
      .checkout-shipping-price{display:block;white-space:nowrap;font-size:17px;font-weight:800;color:#128b8b}
      .checkout-shipping-price-caption{display:block;color:#71818a;font-size:11px;margin-top:6px}
      .checkout-shipping-brand{width:124px;height:124px;border-radius:14px;background:#fff;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:5px;color:#183f78;font-weight:900;font-size:13px;text-align:center;box-sizing:border-box;overflow:hidden;padding:8px;border:1px solid #e6edef;flex:none}
      .checkout-shipping-brand-mark{font-size:32px;line-height:1}.checkout-shipping-brand img{display:block;width:92px;height:92px;max-width:100%;max-height:92px;object-fit:contain;flex:none}.checkout-shipping-brand.tapin img{width:92px;height:92px}.checkout-shipping-brand.postex img,.checkout-shipping-brand.pishtaz img{width:94px;height:94px}.checkout-shipping-brand-name{display:block;font-size:12px;line-height:1.2;color:#263b4b;font-weight:800;white-space:nowrap}
      .checkout-shipping-brand.postex{color:#263b8f}.checkout-shipping-brand.tapin{color:#173c75}
      .checkout-shipping-brand.pishtaz{color:#183f9a}
      @media(max-width:620px){.checkout-shipping-option{grid-template-columns:28px minmax(0,1fr) 76px;gap:9px;padding:13px;min-height:unset}.checkout-shipping-option:has(input:checked){padding:12px}.checkout-shipping-pricebox{grid-column:2;grid-row:2;text-align:right}.checkout-shipping-brand{grid-column:3;grid-row:1/3;width:82px;height:82px;padding:4px}.checkout-shipping-brand img,.checkout-shipping-brand.tapin img,.checkout-shipping-brand.postex img,.checkout-shipping-brand.pishtaz img{width:64px;height:64px;max-height:64px}.checkout-shipping-brand-name{font-size:10px}.checkout-shipping-title{font-size:15px}.checkout-shipping-price{font-size:15px}.checkout-shipping-features{font-size:11px}}
      .checkout-summary-row{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #edf0ef}
      .checkout-summary-total{font-size:17px;font-weight:bold;color:#12857f}
      .checkout-note{font-size:12px;color:#687572;line-height:1.9}
      @media(max-width:520px){.checkout-form-grid{grid-template-columns:1fr}.checkout-field.full{grid-column:auto}.checkout-steps{gap:4px}.checkout-step{font-size:11px;padding:8px 2px}.checkout-actions{flex-direction:column}}
    `;
    document.head.appendChild(style);
  }

  addCheckoutStyles();

  // =====================================================
  // پروفایل
  // =====================================================

  function normalizePublisherPhone(value) {
    return String(value || "")
      .replace(/[\s-]/g, "")
      .replace(/^\+98/, "0")
      .replace(/^98(?=9)/, "0");
  }

  function getCurrentPublisher() {
    const phone = normalizePublisherPhone(localStorage.getItem("userPhone"));
    if (!phone) return null;
    try {
      const publishers = JSON.parse(
        localStorage.getItem("storePublishers") || "[]",
      );
      return Array.isArray(publishers)
        ? publishers.find(
            (p) => normalizePublisherPhone(p.contact || p.phone) === phone,
          ) || null
        : null;
    } catch (_) {
      return null;
    }
  }

  function updatePublisherPortalButton() {
    if (!profileModal) return;
    let button = document.getElementById("publisherPortalEntry");
    const publisher = localStorage.getItem("userName")
      ? getCurrentPublisher()
      : null;
    if (publisher) {
      if (!button) {
        button = document.createElement("button");
        button.id = "publisherPortalEntry";
        button.type = "button";
        button.textContent = "🏢 ورود به پنل من";
        button.style.cssText =
          "display:block;width:calc(100% - 32px);margin:12px 16px;padding:12px 16px;border:0;border-radius:10px;background:#18a7a0;color:white;font:inherit;font-weight:bold;cursor:pointer";
        button.addEventListener("click", function () {
          const current = getCurrentPublisher();
          if (!current) {
            button.remove();
            alert("این شماره به ناشری ثبت‌شده متصل نیست.");
            return;
          }
          openPublisherPortal();
        });
        const modalBox =
          profileModal.querySelector(".modal-box") ||
          profileModal.querySelector(".modal-content") ||
          profileModal.firstElementChild;
        const accountSidebar = profileModal.querySelector(".account-sidebar");
        if (accountSidebar) accountSidebar.appendChild(button);
        else if (modalBox)
          modalBox.insertBefore(button, modalBox.children[1] || null);
      }
      button.style.display = "block";
    } else if (button) button.remove();
  }

  // =====================================================
  // پنل ناشر داخل خود سایت (بدون فایل جداگانه)
  // =====================================================
  const publisherPortal = document.getElementById("publisherPortal");
  let activePublisher = null;
  let publisherProducts = [];
  let publisherOrders = [];
  let publisherPriceUndo = null;
  let publisherPricePreviewRows = [];
  const publisherSelectedProductIds = new Set();
  let publisherPricePreviewVisible = false;
  const publisherTitles = {
    dashboard: "داشبورد ناشر",
    orders: "سفارشات",
    customers: "مشتری‌ها",
    products: "محصولات من",
    prices: "تغییر قیمت",
    inventory: "موجودی کالا",
    info: "اطلاعات من",
  };
  const publisherNormPhone = (value) =>
    String(value || "")
      .replace(/[\s()-]/g, "")
      .replace(/^\+98/, "0")
      .replace(/^98(?=9)/, "0");
  function publisherGetRecord() {
    const phone = publisherNormPhone(localStorage.getItem("userPhone"));
    if (!phone || !localStorage.getItem("userName")) return null;
    const publishers = readStorage("storePublishers", []);
    return Array.isArray(publishers)
      ? publishers.find(
          (p) => publisherNormPhone(p.contact || p.phone) === phone,
        ) || null
      : null;
  }
  function publisherMoney(value) {
    return `${Number(value || 0).toLocaleString("fa-IR")} تومان`;
  }
  function publisherEsc(value) {
    return String(value ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  }
  function publisherOrderItems(order) {
    const items =
      order.items ||
      order.products ||
      order.cartItems ||
      order.orderItems ||
      [];
    return Array.isArray(items) ? items : [];
  }
  function publisherItemId(item) {
    return String(item.productId ?? item.id ?? item.product?.id ?? "");
  }
  function publisherItemQty(item) {
    return Number(item.quantity ?? item.qty ?? 1) || 1;
  }
  function publisherItemPrice(item) {
    return (
      Number(item.price ?? item.unitPrice ?? item.product?.price ?? 0) || 0
    );
  }
  function publisherMatchedItems(order) {
    const byId = new Map(publisherProducts.map((p) => [String(p.id), p]));
    return publisherOrderItems(order)
      .map((item) => ({ item, product: byId.get(publisherItemId(item)) }))
      .filter((entry) => entry.product);
  }
  function publisherOrderAmount(order) {
    return publisherMatchedItems(order).reduce(
      (sum, entry) =>
        sum + publisherItemPrice(entry.item) * publisherItemQty(entry.item),
      0,
    );
  }
  // اطلاعات صاحب حساب و گیرنده سفارش دو هویت جدا هستند.
  function publisherAccountName(order) {
    return String(
      order?.accountName || order?.customerAccount?.name || "ثبت نشده",
    ).trim();
  }
  function publisherAccountPhone(order) {
    return String(
      order?.accountPhone || order?.customerAccount?.phone || "",
    ).trim();
  }
  function publisherOrderName(order) {
    const customer = order?.customer || {};
    return typeof customer === "string"
      ? customer
      : customer.name ||
          [customer.firstName, customer.lastName].filter(Boolean).join(" ") ||
          order.recipientName ||
          order.name ||
          order.customerName ||
          "ثبت نشده";
  }
  function publisherOrderPhone(order) {
    const customer = order?.customer && typeof order.customer === "object"
      ? order.customer
      : {};
    return (
      customer.phone ||
      order.shipping?.phone ||
      order.phone ||
      order.recipientPhone ||
      order.customerPhone ||
      ""
    );
  }
  function publisherOrderStatus(order) {
    return order.status || "در انتظار بررسی";
  }
  function publisherNormalizeText(value) {
    return String(value ?? "")
      .normalize("NFKC")
      .replace(/[يى]/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/[\u200c\s]+/g, " ")
      .trim()
      .toLocaleLowerCase("fa");
  }
  function publisherBelongs(product) {
    if (!product || !activePublisher) return false;
    const publisherId = String(activePublisher.id ?? "");
    const candidateIds = [
      product.publisherId,
      product.publisher_id,
      product.publisherID,
      product.publisher?.id,
      product.publisher?.publisherId,
    ]
      .filter(
        (value) =>
          value !== undefined && value !== null && String(value).trim() !== "",
      )
      .map(String);
    if (publisherId && candidateIds.includes(publisherId)) return true;
    const activeName = publisherNormalizeText(activePublisher.name);
    const candidateNames = [
      product.publisherName,
      product.publisher_name,
      typeof product.publisher === "string"
        ? product.publisher
        : product.publisher?.name,
      product.publisher?.publisherName,
    ]
      .map(publisherNormalizeText)
      .filter(Boolean);
    return Boolean(activeName && candidateNames.includes(activeName));
  }
  function publisherLoadData() {
    activePublisher = publisherGetRecord();
    if (!activePublisher) return false;
    publisherProducts = readStorage("adminProducts", []).filter(
      publisherBelongs,
    );
    publisherOrders = readStorage("orders", []);
    return true;
  }
  function publisherSaveProducts() {
    const all = readStorage("adminProducts", []);
    const changed = new Map(publisherProducts.map((p) => [String(p.id), p]));
    localStorage.setItem(
      "adminProducts",
      JSON.stringify(all.map((p) => changed.get(String(p.id)) || p)),
    );
    const inventory = readStorage("productInventory", {});
    publisherProducts.forEach((p) => {
      inventory[String(p.id)] = Math.max(0, Number(p.stock) || 0);
    });
    localStorage.setItem("productInventory", JSON.stringify(inventory));
  }
  function publisherOrderSortValue(order) {
    for (const key of ["createdAt", "created_at", "timestamp", "date", "orderDate"]) {
      const raw = order?.[key];
      if (raw === undefined || raw === null || raw === "") continue;
      if (typeof raw === "number" && Number.isFinite(raw)) return raw > 1e12 ? raw : raw * 1000;
      const normalized = String(raw).replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
      const parsed = Date.parse(normalized);
      if (Number.isFinite(parsed)) return parsed;
    }
    return 0;
  }
  function publisherNewestOrders(orders) {
    return [...orders].map((order, index) => ({ order, index }))
      .sort((a, b) => publisherOrderSortValue(b.order) - publisherOrderSortValue(a.order) || b.index - a.index)
      .map(({ order }) => order);
  }
  function publisherGetRelatedOrders() {
    return publisherNewestOrders(publisherOrders.filter(
      (order) => publisherMatchedItems(order).length > 0,
    ));
  }
  function publisherRenderProductSelectionTable() {
    // پاک‌سازی انتخاب‌هایی که دیگر متعلق به ناشر فعلی نیستند.
    const ownedIds = new Set(publisherProducts.map((p) => String(p.id)));
    [...publisherSelectedProductIds].forEach((id) => {
      if (!ownedIds.has(id)) publisherSelectedProductIds.delete(id);
    });
    const table = document.getElementById("publisherProductsTable");
    if (table) {
      table.innerHTML =
        publisherProducts
          .map((product) => {
            const id = String(product.id);
            return `<tr><td><input type="checkbox" aria-label="انتخاب ${publisherEsc(product.name || "محصول")}" data-publisher-product-select="${publisherEsc(id)}" ${publisherSelectedProductIds.has(id) ? "checked" : ""}></td><td>${publisherEsc(product.name || "محصول بدون نام")}</td><td>${publisherEsc(product.category || "بدون دسته‌بندی")}</td><td>${publisherMoney(product.price)}</td><td>${Math.max(0, Number(product.stock) || 0).toLocaleString("fa-IR")}</td></tr>`;
          })
          .join("") ||
        '<tr><td colspan="5" class="publisher-portal-empty">هنوز محصولی برای این ناشر ثبت نشده است.</td></tr>';
    }
    publisherUpdateSelectedPriceCount();
  }
  function publisherUpdateSelectedPriceCount() {
    const ownedIds = new Set(publisherProducts.map((p) => String(p.id)));
    const count = [...publisherSelectedProductIds].filter((id) =>
      ownedIds.has(id),
    ).length;
    const el = document.getElementById("publisherSelectedPriceCount");
    if (el)
      el.textContent = `${count.toLocaleString("fa-IR")} محصول انتخاب شده است`;
    return count;
  }
  function publisherPopulatePriceSelectors() {
    const categorySelect = document.getElementById("publisherPriceCategory");
    if (categorySelect) {
      const oldCategory = categorySelect.value;
      const categories = [
        ...new Set(
          publisherProducts
            .map((p) => String(p.category || "بدون دسته‌بندی").trim())
            .filter(Boolean),
        ),
      ].sort((a, b) => a.localeCompare(b, "fa"));
      categorySelect.innerHTML =
        '<option value="">یک دسته‌بندی انتخاب کنید</option>' +
        categories
          .map(
            (c) =>
              `<option value="${publisherEsc(c)}">${publisherEsc(c)}</option>`,
          )
          .join("");
      if (categories.includes(oldCategory)) categorySelect.value = oldCategory;
    }
    publisherRenderProductSelectionTable();
    publisherUpdatePriceScopeUI();
  }
  function publisherUpdatePriceScopeUI() {
    const scope =
      document.getElementById("publisherPriceScope")?.value || "selected";
    const categoryWrap = document.getElementById("publisherPriceCategoryWrap");
    if (categoryWrap) categoryWrap.hidden = scope !== "category";
    publisherUpdateSelectedPriceCount();
  }
  function publisherGetPriceTargets() {
    const scope =
      document.getElementById("publisherPriceScope")?.value || "selected";
    // Always derive the target set from the currently authenticated publisher's products.
    if (scope === "all") return publisherProducts.filter(publisherBelongs);
    if (scope === "category") {
      const category =
        document.getElementById("publisherPriceCategory")?.value || "";
      if (!category) return [];
      return publisherProducts.filter(
        (p) =>
          publisherBelongs(p) &&
          String(p.category || "بدون دسته‌بندی").trim() === category,
      );
    }
    return publisherProducts.filter(
      (p) =>
        publisherBelongs(p) && publisherSelectedProductIds.has(String(p.id)),
    );
  }
  function publisherRenderPriceTable() {
    const amountInput = document.getElementById("publisherPriceAmount");
    const amount = Number(amountInput?.value);
    const mode =
      document.getElementById("publisherPriceMode")?.value || "increaseFixed";
    const targets = publisherGetPriceTargets();
    if (!Number.isFinite(amount) || amount < 0) {
      publisherPricePreviewRows = [];
      const note = document.getElementById("publisherPricePreview");
      if (note) note.textContent = "مقدار تغییر باید صفر یا بیشتر باشد.";
    } else {
      publisherPricePreviewRows = targets.map((p) => {
        const old = Math.max(0, Number(p.price) || 0);
        let next = old;
        if (mode === "increaseFixed") next += amount;
        if (mode === "decreaseFixed") next -= amount;
        if (mode === "increasePercent") next += (next * amount) / 100;
        if (mode === "decreasePercent") next -= (next * amount) / 100;
        return {
          id: String(p.id),
          name: p.name,
          old,
          next: Math.max(0, Math.round(next)),
        };
      });
      const note = document.getElementById("publisherPricePreview");
      if (note)
        note.textContent = publisherPricePreviewRows.length
          ? `${publisherPricePreviewRows.length.toLocaleString("fa-IR")} محصول متعلق به شما برای بررسی آماده است.`
          : "برای این محدوده محصولی انتخاب نشده است. محصولات یا دسته‌بندی را انتخاب کن.";
    }
    const table = document.getElementById("publisherPriceTable");
    const tableWrap = table?.closest(".publisher-portal-table-wrap");
    if (tableWrap) tableWrap.hidden = !publisherPricePreviewVisible;
    if (table && publisherPricePreviewVisible)
      table.innerHTML =
        publisherPricePreviewRows
          .map(
            (p) =>
              `<tr><td>${publisherEsc(p.name)}</td><td>${publisherMoney(p.old)}</td><td>${publisherMoney(p.next)}</td></tr>`,
          )
          .join("") ||
        '<tr><td colspan="3" class="publisher-portal-empty">محصولی برای تغییر قیمت انتخاب نشده است.</td></tr>';
    return publisherPricePreviewRows;
  }
  function publisherOrderSource(order) {
    return order?.data && typeof order.data === "object"
      ? { ...order.data, ...order }
      : order || {};
  }
  function publisherOrderValue(order, field) {
    const o = publisherOrderSource(order),
      customer = o.customer && typeof o.customer === "object" ? o.customer : {};
    const shipping =
      o.shipping && typeof o.shipping === "object"
        ? o.shipping
        : o.delivery && typeof o.delivery === "object"
          ? o.delivery
          : {};
    const address = o.address && typeof o.address === "object" ? o.address : {};
    const delivery =
      o.delivery && typeof o.delivery === "object" ? o.delivery : {};
    const map = {
      phone: [
        customer.phone,
        o.phone,
        o.customerPhone,
        shipping.phone,
        delivery.phone,
      ],
      province: [
        shipping.province,
        delivery.province,
        address.province,
        o.province,
      ],
      city: [shipping.city, delivery.city, address.city, o.city],
      address: [
        shipping.address,
        shipping.fullAddress,
        shipping.addressLine,
        delivery.address,
        delivery.fullAddress,
        address.fullAddress,
        address.address,
        typeof o.address === "string" ? o.address : "",
        o.fullAddress,
        o.shippingAddress,
      ],
      plaque: [shipping.plaque, delivery.plaque, address.plaque, o.plaque],
      unit: [shipping.unit, delivery.unit, address.unit, o.unit],
      postalCode: [
        shipping.postalCode,
        shipping.postal_code,
        delivery.postalCode,
        address.postalCode,
        o.postalCode,
        o.postal_code,
      ],
      notes: [
        shipping.deliveryNotes,
        shipping.notes,
        delivery.deliveryNotes,
        delivery.notes,
        o.deliveryNotes,
        o.shippingNotes,
        o.notes,
      ],
      method: [
        o.shippingMethod,
        o.deliveryMethod,
        o.shippingType,
        shipping.method,
        shipping.type,
        delivery.method,
        delivery.type,
      ],
      shippingCost: [
        o.shippingCost,
        o.deliveryCost,
        shipping.cost,
        shipping.price,
        delivery.cost,
        delivery.price,
      ],
      total: [o.finalTotal, o.grandTotal, o.orderTotal, o.total, o.subtotal],
    };
    const value = (map[field] || []).find(
      (v) => v !== undefined && v !== null && String(v).trim() !== "",
    );
    return value === undefined ? "" : value;
  }
  function publisherShowOrderDetails(id) {
    const order = publisherOrders.find(
      (o, index) => String(o.id ?? o.orderNumber ?? index) === String(id),
    );
    if (!order) return;
    const source = publisherOrderSource(order),
      matched = publisherMatchedItems(order);
    const itemsHtml = matched.length
      ? `<div class="publisher-order-details-table-wrap"><table><thead><tr><th>محصول</th><th>تعداد</th><th>قیمت واحد</th><th>جمع</th></tr></thead><tbody>${matched.map(({ item, product }) => `<tr><td>${publisherEsc(product.name || item.name || "محصول")}</td><td>${publisherItemQty(item).toLocaleString("fa-IR")}</td><td>${publisherMoney(publisherItemPrice(item))}</td><td>${publisherMoney(publisherItemPrice(item) * publisherItemQty(item))}</td></tr>`).join("")}</tbody></table></div>`
      : "<p>جزئیات محصولات در این سفارش ذخیره نشده است.</p>";
    const rows = [
      ["شماره سفارش", `#${order.id ?? order.orderNumber ?? id}`],
      ["نام مشتری (صاحب حساب)", publisherAccountName(order)],
      ["شماره مشتری (شماره حساب)", publisherAccountPhone(order) || "ثبت نشده"],
      ["نام گیرنده سفارش", publisherOrderName(order)],
      [
        "شماره گیرنده سفارش",
        publisherOrderValue(order, "phone") || publisherOrderPhone(order) || "ثبت نشده",
      ],
      ["وضعیت سفارش", publisherOrderStatus(order)],
      ["تاریخ سفارش", order.date || order.createdAt || "ثبت نشده"],
      ["روش ارسال", publisherOrderValue(order, "method")],
      ["استان", publisherOrderValue(order, "province")],
      ["شهر", publisherOrderValue(order, "city")],
      ["آدرس کامل", publisherOrderValue(order, "address")],
      ["پلاک", publisherOrderValue(order, "plaque")],
      ["واحد", publisherOrderValue(order, "unit")],
      ["کد پستی", publisherOrderValue(order, "postalCode")],
      ["توضیحات ارسال", publisherOrderValue(order, "notes")],
      [
        "هزینه ارسال سفارش",
        publisherMoney(publisherOrderValue(order, "shippingCost") || 0),
      ],
      ["مبلغ محصولات این ناشر", publisherMoney(publisherOrderAmount(order))],
      [
        "مبلغ کل سفارش",
        publisherMoney(publisherOrderValue(order, "total") || 0),
      ],
    ];
    document.getElementById("publisherOrderDetailsTitle").textContent =
      `جزئیات سفارش شماره ${order.id ?? order.orderNumber ?? id}`;
    document.getElementById("publisherOrderDetailsContent").innerHTML =
      `<h4>محصولات متعلق به شما</h4>${itemsHtml}<h4 class="publisher-order-details-subhead">اطلاعات مشتری و ارسال</h4><div class="publisher-order-details-grid">${rows.map(([label, value]) => `<div class="publisher-order-detail-item"><span>${publisherEsc(label)}</span><strong>${publisherEsc(String(value || "ثبت نشده"))}</strong></div>`).join("")}</div>`;
    document.getElementById(
      "publisherDetailsInvoice",
    ).dataset.publisherInvoice = String(order.id ?? order.orderNumber ?? id);
    const modal = document.getElementById("publisherOrderDetailsModal");
    modal.hidden = false;
  }
  function publisherPrintInvoice(id) {
    const order = publisherOrders.find(
      (o, index) => String(o.id ?? o.orderNumber ?? index) === String(id),
    );
    if (!order) return;
    const matched = publisherMatchedItems(order),
      amount = publisherOrderAmount(order);
    const rows = matched
      .map(({ item, product }, index) => {
        const qty = publisherItemQty(item),
          price = publisherItemPrice(item);
        return `<tr><td>${(index + 1).toLocaleString("fa-IR")}</td><td>${publisherEsc(product.name || item.name || "محصول")}</td><td>${qty.toLocaleString("fa-IR")}</td><td>${publisherMoney(price)}</td><td>${publisherMoney(price * qty)}</td></tr>`;
      })
      .join("");
    const w = window.open("", "_blank", "width=900,height=750");
    if (!w) {
      alert("پنجره فاکتور باز نشد؛ اجازه بازشدن پنجره‌های جدید را بده.");
      return;
    }
    const val = (field) =>
      publisherEsc(String(publisherOrderValue(order, field) || "ثبت نشده"));
    w.document.write(
      `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>فاکتور ناشر ${publisherEsc(activePublisher?.name || "")}</title><style>body{font-family:Tahoma,Arial,sans-serif;color:#263238;margin:28px;font-size:13px}header{display:flex;justify-content:space-between;border-bottom:2px solid #18a7a0;padding-bottom:15px}h1{font-size:22px}h2{font-size:16px;margin-top:22px}.meta{background:#f4f8f7;padding:14px;border-radius:8px;line-height:2;margin:18px 0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.grid div{border:1px solid #ddd;padding:10px;border-radius:7px}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #ddd;padding:10px;text-align:right}th{background:#eef8f7}.total{text-align:left;font-size:17px;font-weight:bold;margin-top:20px}@media print{button{display:none}body{margin:12mm}}</style></head><body><header><div><h1>${publisherEsc(activePublisher?.name || "ناشر")}</h1><div>فاکتور محصولات این ناشر</div></div><div><strong>شماره سفارش:</strong> ${publisherEsc(String(order.id ?? order.orderNumber ?? id))}<br><strong>تاریخ:</strong> ${publisherEsc(order.date || order.createdAt || "ثبت نشده")}</div></header><h2>اطلاعات مشتری و گیرنده سفارش</h2><div class="grid"><div><b>نام مشتری (صاحب حساب):</b> ${publisherEsc(publisherAccountName(order))}</div><div><b>شماره مشتری (شماره حساب):</b> ${publisherEsc(publisherAccountPhone(order) || "ثبت نشده")}</div><div><b>نام گیرنده:</b> ${publisherEsc(publisherOrderName(order))}</div><div><b>شماره گیرنده:</b> ${val("phone")}</div><div><b>روش ارسال:</b> ${val("method")}</div><div><b>وضعیت:</b> ${publisherEsc(publisherOrderStatus(order))}</div><div><b>استان / شهر:</b> ${val("province")} / ${val("city")}</div><div><b>کد پستی:</b> ${val("postalCode")}</div><div style="grid-column:1/-1"><b>آدرس:</b> ${val("address")}</div><div><b>پلاک:</b> ${val("plaque")}</div><div><b>واحد:</b> ${val("unit")}</div><div style="grid-column:1/-1"><b>توضیحات ارسال:</b> ${val("notes")}</div></div><h2>اقلام متعلق به ${publisherEsc(activePublisher?.name || "ناشر")}</h2><table><thead><tr><th>ردیف</th><th>نام محصول</th><th>تعداد</th><th>قیمت واحد</th><th>جمع</th></tr></thead><tbody>${rows || '<tr><td colspan="5">محصولی ثبت نشده است.</td></tr>'}</tbody></table><div class="meta"><b>هزینه ارسال کل سفارش:</b> ${publisherMoney(publisherOrderValue(order, "shippingCost") || 0)}<br>هزینه ارسال بالا مربوط به کل سفارش است و در مبلغ محصولات این ناشر محاسبه نشده است.</div><div class="total">جمع محصولات این ناشر: ${publisherMoney(amount)}</div><p style="margin-top:35px;color:#667">این فاکتور فقط شامل محصولات متعلق به ناشر انتخاب‌شده است.</p><script>window.onload=()=>setTimeout(()=>window.print(),250)<\/script></body></html>`,
    );
    w.document.close();
  }
  function publisherCloseOrderDetails() {
    const modal = document.getElementById("publisherOrderDetailsModal");
    if (modal) modal.hidden = true;
  }

  function publisherSeenOrdersStorageKey() {
    const publisherKey = String(activePublisher?.id ?? activePublisher?.name ?? "publisher")
      .replace(/[^\w\u0600-\u06FF-]/g, "_");
    return `publisherSeenOrders_${publisherKey}`;
  }
  function publisherGetSeenOrderIds() {
    const saved = readStorage(publisherSeenOrdersStorageKey(), []);
    return new Set(Array.isArray(saved) ? saved.map(String) : []);
  }
  function publisherOrderIdentifier(order) {
    const index = publisherOrders.indexOf(order);
    return String(order?.id ?? order?.orderNumber ?? index);
  }
  function publisherMarkOrderSeen(id) {
    const seen = publisherGetSeenOrderIds();
    seen.add(String(id));
    localStorage.setItem(
      publisherSeenOrdersStorageKey(),
      JSON.stringify([...seen]),
    );
  }
  function publisherRenderNewOrders(relatedOrders) {
    const list = document.getElementById("publisherNewOrdersList");
    const count = document.getElementById("publisherNewOrdersCount");
    if (!list) return;

    const seen = publisherGetSeenOrderIds();
    const newestFirst = publisherNewestOrders(relatedOrders);
    const newOrders = newestFirst.filter(
      (order) => !seen.has(publisherOrderIdentifier(order)),
    );
    if (count) {
      count.textContent = `${newOrders.length.toLocaleString("fa-IR")} سفارش جدید`;
      count.classList.toggle("has-new", newOrders.length > 0);
    }
    if (!newOrders.length) {
      list.innerHTML = '<p class="publisher-portal-empty">🎉 سفارش جدیدی برای محصولات شما وجود ندارد.</p>';
      return;
    }

    list.innerHTML = newOrders.map((order) => {
      const id = publisherOrderIdentifier(order);
      const products = publisherMatchedItems(order).map(({item, product}) => {
        const name = publisherEsc(product.name || item.name || "محصول");
        const qty = publisherItemQty(item);
        return `<span class="publisher-new-order-product">${name} <b>× ${qty.toLocaleString("fa-IR")}</b></span>`;
      }).join("");
      return `
        <article class="publisher-new-order-card">
          <div class="publisher-new-order-top">
            <strong>سفارش شماره #${publisherEsc(id)}</strong>
            <span class="publisher-new-order-badge">جدید</span>
          </div>
          <div class="publisher-new-order-info">
            <span>👤 مشتری: ${publisherEsc(publisherAccountName(order))}</span>
            <span>📞 شماره مشتری: ${publisherEsc(publisherAccountPhone(order) || "ثبت نشده")}</span>
            <span>📦 گیرنده: ${publisherEsc(publisherOrderName(order))}</span>
            <span>📱 شماره گیرنده: ${publisherEsc(publisherOrderPhone(order) || "ثبت نشده")}</span>
            <span>📅 ${publisherEsc(order.date || order.createdAt || "تاریخ ثبت نشده")}</span>
            <span>وضعیت: <b>${publisherEsc(publisherOrderStatus(order))}</b></span>
          </div>
          <div class="publisher-new-order-products">${products || "جزئیات کالا ثبت نشده است"}</div>
          <div class="publisher-new-order-bottom">
            <strong>مبلغ محصولات شما: ${publisherMoney(publisherOrderAmount(order))}</strong>
            <div class="publisher-new-order-actions">
              <button type="button" class="publisher-portal-small-btn" data-publisher-order-details="${publisherEsc(id)}">مشاهده جزئیات</button>
              <button type="button" class="publisher-portal-small-btn publisher-order-secondary" data-publisher-mark-seen="${publisherEsc(id)}">علامت‌گذاری به‌عنوان دیده‌شده</button>
            </div>
          </div>
        </article>`;
    }).join("");
  }

  function publisherRender() {
    if (!publisherPortal || !activePublisher) return;
    const relatedOrders = publisherGetRelatedOrders();
    publisherRenderNewOrders(relatedOrders);
    const customers = new Map();
    relatedOrders.forEach((order) => {
      const phone = publisherAccountPhone(order) || publisherOrderPhone(order) || publisherOrderName(order);
      const customer = customers.get(phone) || {
        name: publisherAccountName(order) !== "ثبت نشده" ? publisherAccountName(order) : publisherOrderName(order),
        phone: publisherAccountPhone(order) || publisherOrderPhone(order),
        count: 0,
        total: 0,
      };
      customer.count += 1;
      customer.total += publisherOrderAmount(order);
      customers.set(phone, customer);
    });
    const customerRows = [...customers.values()];
    const setText = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    };
    setText(
      "publisherStatProducts",
      publisherProducts.length.toLocaleString("fa-IR"),
    );
    setText(
      "publisherStatOrders",
      relatedOrders.length.toLocaleString("fa-IR"),
    );
    setText(
      "publisherStatLow",
      publisherProducts
        .filter((p) => Number(p.stock) <= 5)
        .length.toLocaleString("fa-IR"),
    );
    setText(
      "publisherStatCustomers",
      customerRows.length.toLocaleString("fa-IR"),
    );
    const empty = (span, message) =>
      `<tr><td colspan="${span}" class="publisher-portal-empty">${message}</td></tr>`;
    const recent = document.getElementById("publisherRecentOrders");
    if (recent)
      recent.innerHTML =
        publisherNewestOrders(relatedOrders)
          .slice(0, 5)
          .map(
            (o) =>
              `<tr><td>#${publisherEsc(o.id || o.orderNumber || "—")}</td><td>${publisherEsc(publisherAccountName(o) !== "ثبت نشده" ? publisherAccountName(o) : publisherOrderName(o))}</td><td>${publisherEsc(o.date || o.createdAt || "—")}</td><td>${publisherMoney(publisherOrderAmount(o))}</td><td>${publisherEsc(publisherOrderStatus(o))}</td></tr>`,
          )
          .join("") || empty(5, "سفارشی برای محصولات شما پیدا نشد.");
    const ordersTable = document.getElementById("publisherOrdersTable");
    if (ordersTable)
      ordersTable.innerHTML =
        publisherNewestOrders(relatedOrders)
          .map((o, index) => {
            const oid = String(o.id ?? o.orderNumber ?? index);
            const items = publisherMatchedItems(o)
              .map(
                (x) =>
                  `${publisherEsc(x.product.name)} × ${publisherItemQty(x.item)}`,
              )
              .join("، ");
            return `<tr><td>#${publisherEsc(oid)}</td><td>${publisherEsc(publisherAccountName(o) !== "ثبت نشده" ? publisherAccountName(o) : "ثبت نشده")}</td><td>${publisherEsc(publisherAccountPhone(o) || "—")}</td><td>${publisherEsc(publisherOrderName(o))}</td><td>${publisherEsc(publisherOrderPhone(o) || "—")}</td><td>${items}</td><td>${publisherMoney(publisherOrderAmount(o))}</td><td><select data-publisher-order-status="${publisherEsc(oid)}">${["در انتظار پرداخت", "در انتظار بررسی", "در حال پردازش", "ارسال شد", "تکمیل شد"].map((s) => `<option ${publisherOrderStatus(o) === s ? "selected" : ""}>${s}</option>`).join("")}</select></td><td><div class="publisher-order-actions"><button type="button" class="publisher-portal-small-btn" data-publisher-save-order="${publisherEsc(oid)}">ذخیره وضعیت</button><button type="button" class="publisher-portal-small-btn publisher-order-secondary" data-publisher-order-details="${publisherEsc(oid)}">جزئیات ارسال</button><button type="button" class="publisher-portal-small-btn" data-publisher-invoice="${publisherEsc(oid)}">فاکتور</button></div></td></tr>`;
          })
          .join("") || empty(9, "سفارشی موجود نیست.");
    const customerTable = document.getElementById("publisherCustomersTable");
    if (customerTable)
      customerTable.innerHTML =
        customerRows
          .map(
            (c) =>
              `<tr><td>${publisherEsc(c.name)}</td><td>${publisherEsc(c.phone || "—")}</td><td>${c.count.toLocaleString("fa-IR")}</td><td>${publisherMoney(c.total)}</td></tr>`,
          )
          .join("") || empty(4, "مشتری‌ای ثبت نشده است.");
    const inventory = document.getElementById("publisherInventoryTable");
    if (inventory)
      inventory.innerHTML =
        publisherProducts
          .map(
            (p) =>
              `<tr><td>${publisherEsc(p.name)}</td><td>${publisherEsc(p.category || "—")}</td><td><input type="number" min="0" value="${Math.max(0, Number(p.stock) || 0)}" data-publisher-stock="${publisherEsc(p.id)}"></td><td>${Number(p.stock) <= 5 ? "موجودی کم" : "موجود"}</td><td><button type="button" class="publisher-portal-small-btn" data-publisher-save-stock="${publisherEsc(p.id)}">ذخیره</button></td></tr>`,
          )
          .join("") ||
        empty(
          5,
          "هنوز محصولی برای نمایش در این بخش ثبت نشده است.",
        );
    setText("publisherInfoName", activePublisher.name || "");
    const name = document.getElementById("publisherInfoName");
    if (name) name.value = activePublisher.name || "";
    const phone = document.getElementById("publisherInfoPhone");
    if (phone)
      phone.value = activePublisher.contact || activePublisher.phone || "";
    const notes = document.getElementById("publisherInfoNotes");
    if (notes) notes.value = activePublisher.notes || "";
    const logo = document.getElementById("publisherInfoLogo");
    if (logo) logo.value = activePublisher.logo || "";
    const logoPreview = document.getElementById("publisherInfoLogoPreview");
    const logoImage = document.getElementById("publisherInfoLogoImage");
    if (logoPreview && logoImage) {
      const logoValue = String(activePublisher.logo || "").trim();
      if (logoValue) {
        logoImage.src = logoValue;
        logoPreview.hidden = false;
      } else {
        logoImage.removeAttribute("src");
        logoPreview.hidden = true;
      }
      logoImage.onerror = () => {
        logoPreview.hidden = true;
      };
    }
    publisherPopulatePriceSelectors();
    publisherRenderPriceTable();
  }
  function openPublisherPortal() {
    const publisher = publisherGetRecord();
    if (!publisher) {
      updatePublisherPortalButton();
      alert("این شماره موبایل به ناشر ثبت‌شده‌ای متصل نیست.");
      return;
    }
    const previousPublisherId = String(
      activePublisher?.id ?? activePublisher?.name ?? "",
    );
    const nextPublisherId = String(publisher.id ?? publisher.name ?? "");
    if (previousPublisherId !== nextPublisherId)
      publisherSelectedProductIds.clear();
    publisherPricePreviewVisible = false;
    activePublisher = publisher;
    if (!publisherLoadData()) {
      alert("اطلاعات ناشر پیدا نشد.");
      return;
    }
    if (profileModal) closeModal(profileModal);
    publisherPortal.hidden = false;
    publisherPortal.classList.add("is-open");
    document.body.classList.add("publisher-portal-open");
    document
      .querySelectorAll(".publisher-portal-page")
      .forEach((page) =>
        page.classList.toggle("active", page.id === "publisher-page-dashboard"),
      );
    document
      .querySelectorAll(".publisher-portal-nav[data-publisher-page]")
      .forEach((button) =>
        button.classList.toggle(
          "active",
          button.dataset.publisherPage === "dashboard",
        ),
      );
    setPublisherTitle("dashboard");
    publisherRender();
    window.scrollTo({ top: 0, behavior: "auto" });
  }
  function closePublisherPortal() {
    if (publisherPortal) {
      publisherPortal.hidden = true;
      publisherPortal.classList.remove("is-open");
    }
    document.body.classList.remove("publisher-portal-open");
  }
  function setPublisherTitle(page) {
    const title = document.getElementById("publisherPortalTitle");
    if (title) title.textContent = publisherTitles[page] || "پنل ناشر";
  }
  document
    .querySelectorAll(".publisher-portal-nav[data-publisher-page]")
    .forEach((button) =>
      button.addEventListener("click", () => {
        const page = button.dataset.publisherPage;
        document
          .querySelectorAll(".publisher-portal-page")
          .forEach((el) =>
            el.classList.toggle("active", el.id === `publisher-page-${page}`),
          );
        document
          .querySelectorAll(".publisher-portal-nav[data-publisher-page]")
          .forEach((el) => el.classList.toggle("active", el === button));
        setPublisherTitle(page);
        document
          .getElementById("publisherPortalSidebar")
          ?.classList.remove("open");
      }),
    );
  document
    .getElementById("publisherPortalBack")
    ?.addEventListener("click", closePublisherPortal);
  document
    .getElementById("publisherPortalMenu")
    ?.addEventListener("click", () =>
      document
        .getElementById("publisherPortalSidebar")
        ?.classList.toggle("open"),
    );
  document
    .getElementById("publisherPortalLogout")
    ?.addEventListener("click", closePublisherPortal);
  document
    .getElementById("publisherPriceAmount")
    ?.addEventListener("input", () => {
      publisherPricePreviewVisible = false;
      publisherRenderPriceTable();
    });
  document
    .getElementById("publisherPriceMode")
    ?.addEventListener("change", () => {
      publisherPricePreviewVisible = false;
      publisherRenderPriceTable();
    });
  document
    .getElementById("publisherPriceScope")
    ?.addEventListener("change", () => {
      publisherPricePreviewVisible = false;
      publisherUpdatePriceScopeUI();
      publisherRenderPriceTable();
    });
  document
    .getElementById("publisherProductsTable")
    ?.addEventListener("change", (event) => {
      const checkbox = event.target.closest("[data-publisher-product-select]");
      if (!checkbox) return;
      const id = String(checkbox.dataset.publisherProductSelect);
      const product = publisherProducts.find((p) => String(p.id) === id);
      if (!product || !publisherBelongs(product)) {
        checkbox.checked = false;
        publisherSelectedProductIds.delete(id);
        return;
      }
      if (checkbox.checked) publisherSelectedProductIds.add(id);
      else publisherSelectedProductIds.delete(id);
      publisherUpdateSelectedPriceCount();
      publisherPricePreviewVisible = false;
      publisherRenderPriceTable();
    });
  document
    .getElementById("publisherSelectAllProducts")
    ?.addEventListener("click", () => {
      publisherProducts
        .filter(publisherBelongs)
        .forEach((p) => publisherSelectedProductIds.add(String(p.id)));
      publisherPricePreviewVisible = false;
      publisherRenderProductSelectionTable();
      publisherRenderPriceTable();
    });
  document
    .getElementById("publisherClearProductSelection")
    ?.addEventListener("click", () => {
      publisherSelectedProductIds.clear();
      publisherPricePreviewVisible = false;
      publisherRenderProductSelectionTable();
      publisherRenderPriceTable();
    });
  document
    .getElementById("publisherGoToPriceChanges")
    ?.addEventListener("click", () => {
      const page = document.getElementById("publisher-page-prices");
      document
        .querySelectorAll(".publisher-portal-page")
        .forEach((el) => el.classList.toggle("active", el === page));
      document
        .querySelectorAll(".publisher-portal-nav[data-publisher-page]")
        .forEach((el) =>
          el.classList.toggle("active", el.dataset.publisherPage === "prices"),
        );
      setPublisherTitle("prices");
      publisherUpdateSelectedPriceCount();
      publisherRenderPriceTable();
    });
  document
    .getElementById("publisherPriceCategory")
    ?.addEventListener("change", () => {
      publisherPricePreviewVisible = false;
      publisherRenderPriceTable();
    });
  document
    .getElementById("publisherPreviewPrice")
    ?.addEventListener("click", () => {
      publisherPricePreviewVisible = true;
      publisherRenderPriceTable();
    });
  document
    .getElementById("publisherApplyPrice")
    ?.addEventListener("click", () => {
      if (!publisherPricePreviewVisible) {
        alert("ابتدا روی «پیش‌نمایش تغییرات» بزن و نتیجه را بررسی کن.");
        return;
      }
      const rows = publisherRenderPriceTable();
      if (
        (document.getElementById("publisherPriceScope")?.value ||
          "selected") === "selected" &&
        publisherUpdateSelectedPriceCount() === 0
      ) {
        alert("ابتدا محصولات را در بخش «محصولات من» انتخاب کن.");
        return;
      }
      if (!rows.length) {
        alert("ابتدا محصولات یا دسته‌بندی موردنظر را انتخاب کن.");
        return;
      }
      const changedRows = rows.filter((r) => r.old !== r.next);
      if (!changedRows.length) {
        alert("قیمت هیچ‌کدام از محصولات انتخابی تغییر نمی‌کند.");
        return;
      }
      if (
        !confirm(
          `قیمت ${changedRows.length.toLocaleString("fa-IR")} محصول انتخابی تغییر کند؟`,
        )
      )
        return;
      publisherPriceUndo = changedRows.map((r) => ({
        id: String(r.id),
        price:
          publisherProducts.find((p) => String(p.id) === String(r.id))?.price ??
          r.old,
      }));
      const next = new Map(changedRows.map((p) => [String(p.id), p.next]));
      publisherProducts.forEach((p) => {
        if (next.has(String(p.id))) p.price = next.get(String(p.id));
      });
      publisherSaveProducts();
      publisherRender();
      alert("قیمت محصولات انتخابی شما به‌روزرسانی شد.");
    });
  document
    .getElementById("publisherUndoPrice")
    ?.addEventListener("click", () => {
      if (!publisherPriceUndo || !publisherPriceUndo.length) {
        alert("تغییر قابل بازگردانی وجود ندارد.");
        return;
      }
      const old = new Map(
        publisherPriceUndo.map((p) => [String(p.id), p.price]),
      );
      publisherProducts.forEach((p) => {
        if (old.has(String(p.id))) p.price = old.get(String(p.id));
      });
      publisherPriceUndo = null;
      publisherSaveProducts();
      publisherRender();
      alert("آخرین تغییر قیمت برگردانده شد.");
    });
  document
    .getElementById("publisherPortal")
    ?.addEventListener("click", (event) => {
      const stockButton = event.target.closest("[data-publisher-save-stock]");
      if (stockButton) {
        const id = stockButton.dataset.publisherSaveStock;
        const input = publisherPortal.querySelector(
          `[data-publisher-stock="${CSS.escape(id)}"]`,
        );
        const product = publisherProducts.find(
          (p) => String(p.id) === String(id),
        );
        if (product && input) {
          product.stock = Math.max(0, Number(input.value) || 0);
          publisherSaveProducts();
          publisherRender();
        }
      }
      const orderButton = event.target.closest("[data-publisher-save-order]");
      if (orderButton) {
        const id = orderButton.dataset.publisherSaveOrder;
        const select = publisherPortal.querySelector(
          `[data-publisher-order-status="${CSS.escape(id)}"]`,
        );
        const allOrders = readStorage("orders", []);
        const order = allOrders.find(
          (o, index) => String(o.id ?? o.orderNumber ?? index) === String(id),
        );
        if (order && select) {
          order.status = select.value;
          saveOrders(allOrders);
          if (["تکمیل شد", "تکمیل‌شده", "تکمیل شده"].includes(String(order.status).trim())) awardLoyaltyPoints(order.id);
          publisherOrders = allOrders;
          publisherRender();
          alert("وضعیت سفارش ذخیره شد.");
        }
      }
      const seenButton = event.target.closest("[data-publisher-mark-seen]");
      if (seenButton) {
        publisherMarkOrderSeen(seenButton.dataset.publisherMarkSeen);
        publisherRender();
        return;
      }
      const detailsButton = event.target.closest(
        "[data-publisher-order-details]",
      );
      if (detailsButton) {
        publisherMarkOrderSeen(detailsButton.dataset.publisherOrderDetails);
        publisherRender();
        publisherShowOrderDetails(detailsButton.dataset.publisherOrderDetails);
      }
      const invoiceButton = event.target.closest("[data-publisher-invoice]");
      if (invoiceButton)
        publisherPrintInvoice(invoiceButton.dataset.publisherInvoice);
      const closeDetails = event.target.closest(
        "[data-publisher-close-details]",
      );
      if (closeDetails) publisherCloseOrderDetails();
      if (event.target.id === "publisherOrderDetailsModal")
        publisherCloseOrderDetails();
      if (event.target.id === "publisherDetailsInvoice")
        publisherPrintInvoice(event.target.dataset.publisherInvoice);
    });

  function updateProfileUI() {
    const savedName = localStorage.getItem("userName");

    if (savedName) {
      if (loginBtn) loginBtn.style.display = "none";
      if (profileBtn) profileBtn.style.display = "inline-flex";
      if (profileName) profileName.textContent = savedName;
    } else {
      if (loginBtn) loginBtn.style.display = "";
      if (profileBtn) profileBtn.style.display = "none";
    }

    updatePublisherPortalButton();
    updateFavoritesCount();
  }

  // =====================================================
  // علاقه‌مندی‌ها
  // =====================================================

  let favorites = readAccountStorage("favorites", []);
  if (!Array.isArray(favorites)) favorites = [];
  favorites = favorites.map(String);

  function saveFavorites() {
    writeAccountStorage("favorites", favorites);
    updateFavoritesCount();
  }

  function isFavorite(id) {
    return favorites.includes(String(id));
  }

  function updateFavoritesCount() {
    const count = document.getElementById("favoritesCount");
    if (count) count.textContent = favorites.length.toLocaleString("fa-IR");
  }

  // صفحه مستقل همه محصولات از همان داده‌های adminProducts استفاده می‌کند.
  const isAllProductsPage =
    document.body.classList.contains("all-products-page");

  // صفحه اصلی فقط 10 محصول اولِ فعال را نمایش می‌دهد؛ فهرست کامل در دسترس می‌ماند.
  const HOME_PRODUCT_LIMIT = 10;
  let showingAllProducts = false;
  let lastRenderedProductIds = [];

  // =====================================================
  // جست‌وجوی هوشمند و فیلترهای پیشرفته (منتقل‌شده از نسخه قبلی)
  // =====================================================
  const SEARCH_HISTORY_KEY = "olulalbabSearchHistory";
  // اگر کاربر از «مشاهده همه» محصولات مشابه وارد شده باشد، فقط همان دسته نمایش داده شود.
  const relatedCategoryFromUrl = isAllProductsPage
    ? new URLSearchParams(window.location.search).get("category") || ""
    : "";
  let searchCategoryFilter = relatedCategoryFromUrl;
  let searchPublisherFilter = "";
  let searchAuthorFilter = "";
  let searchTranslatorFilter = "";
  let searchYearFilter = "";
  let searchMinPrice = "";
  let searchMaxPrice = "";
  let searchSortMode = "relevance";
  let activeSearchSuggestion = -1;

  function normalizeSearchText(value) {
    return String(value ?? "")
      .toLowerCase()
      .replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[ۀة]/g, "ه")
      .replace(/[أإٱآ]/g, "ا").replace(/[ؤ]/g, "و").replace(/[ئ]/g, "ی")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
      .replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/[\u200c\u200f\u200e]/g, " ")
      .replace(/[\s\-_/،,؛;:()[\]{}]+/g, " ").trim();
  }

  function searchFields(product) {
    // جست‌وجو فقط بر اساس نام محصول انجام می‌شود.
    return [product.name]
      .filter(value => value !== null && value !== undefined && String(value).trim() !== "")
      .map(normalizeSearchText);
  }

  function editDistance(a, b) {
    if (a === b) return 0;
    if (!a) return b.length;
    if (!b) return a.length;
    if (Math.abs(a.length - b.length) > 3) return 4;
    let previous = Array.from({length:b.length + 1}, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const current = [i];
      for (let k = 1; k <= b.length; k++) {
        current[k] = Math.min(current[k-1] + 1, previous[k] + 1,
          previous[k-1] + (a[i-1] === b[k-1] ? 0 : 1));
      }
      previous = current;
    }
    return previous[b.length];
  }

  function productSearchScore(product, query) {
    const q = normalizeSearchText(query);
    if (!q) return 1;
    const fields = searchFields(product);
    const name = normalizeSearchText(product.name);
    const tokens = q.split(" ").filter(Boolean);
    let score = 0;
    if (name === q) score += 120;
    if (name.startsWith(q)) score += 85;
    if (name.includes(q)) score += 70;
    fields.forEach((field, index) => {
      if (field === q) score = Math.max(score, index === 0 ? 120 : 65);
      else if (field.includes(q)) score = Math.max(score, index === 0 ? 70 : 45);
    });
    let matched = 0;
    tokens.forEach(token => {
      let best = 0;
      fields.forEach((field, index) => {
        if (field.includes(token)) best = Math.max(best, index === 0 ? 28 : 18);
        else {
          for (const word of field.split(" ")) {
            if (token.length >= 3 && Math.abs(word.length-token.length) <= 2 &&
                editDistance(token, word) <= (token.length >= 6 ? 2 : 1)) {
              best = Math.max(best, index === 0 ? 16 : 10);
            }
          }
        }
      });
      if (best) matched++;
      score += best;
    });
    if (tokens.length && matched === tokens.length) score += 24;
    return score;
  }

  function readSearchHistory() {
    try {
      const value = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || "[]");
      return Array.isArray(value) ? value.filter(x => typeof x === "string").slice(0, 8) : [];
    } catch (_) { return []; }
  }

  function saveSearchHistory(value) {
    const query = String(value || "").trim();
    if (query.length < 2) return;
    const history = [query, ...readSearchHistory().filter(x =>
      normalizeSearchText(x) !== normalizeSearchText(query))].slice(0, 8);
    try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(history)); } catch (_) {}
  }

  function getVisibleProducts() {
    const activeProducts = products.filter(
      product => product.status !== "inactive" && !product.isDemoCurriculumBook
    );
    const query = searchInput ? searchInput.value.trim() : "";
    let result = activeProducts;
    if (isPublisherBooksPage) {
      const targetId = String(publisherPageId || "");
      const targetName = normalizeSearchText(publisherPageName);
      result = result.filter(product => {
        const ids = [
          product.publisherId, product.publisher_id, product.publisherID,
          product.publisher?.id, product.publisher?.publisherId
        ].filter(value => value !== undefined && value !== null && String(value).trim() !== "").map(String);
        const names = [
          product.publisherName, product.publisher_name,
          typeof product.publisher === "string" ? product.publisher : product.publisher?.name
        ].filter(Boolean).map(normalizeSearchText);
        return (targetId && ids.includes(targetId)) || (targetName && names.includes(targetName));
      });
    }
    if (query) {
      result = result.map(product => ({product, score:productSearchScore(product, query)}))
        .filter(item => item.score >= 10)
        .sort((a,b) => b.score-a.score)
        .map(item => item.product);
    }
    if (searchCategoryFilter) result = result.filter(p => normalizeSearchText(p.category) === normalizeSearchText(searchCategoryFilter));
    if (searchPublisherFilter) result = result.filter(p => normalizeSearchText(p.publisherName || p.publisher) === normalizeSearchText(searchPublisherFilter));
    if (searchAuthorFilter) result = result.filter(p => normalizeSearchText(p.author) === normalizeSearchText(searchAuthorFilter));
    if (searchTranslatorFilter) result = result.filter(p => normalizeSearchText(p.translator) === normalizeSearchText(searchTranslatorFilter));
    if (searchYearFilter) result = result.filter(p => normalizeSearchText(p.publishYear || p.year || p.yearMade) === normalizeSearchText(searchYearFilter));
    if (searchMinPrice !== "") result = result.filter(p => Number(p.price || 0) >= Number(searchMinPrice));
    if (searchMaxPrice !== "") result = result.filter(p => Number(p.price || 0) <= Number(searchMaxPrice));
    if (searchSortMode === "price-asc") result = [...result].sort((a,b) => Number(a.price||0)-Number(b.price||0));
    else if (searchSortMode === "price-desc") result = [...result].sort((a,b) => Number(b.price||0)-Number(a.price||0));
    else if (searchSortMode === "newest") result = [...result].sort((a,b) =>
      String(b.publishYear||b.year||"").localeCompare(String(a.publishYear||a.year||""),"fa",{numeric:true}) ||
      Number(b.id||0)-Number(a.id||0));
    else if (searchSortMode === "popular") result = [...result].sort((a,b) => Number(b.salesCount||0)-Number(a.salesCount||0));
    return result;
  }

  function setupAdvancedSearch() {
    const box = document.querySelector(".search-box");
    if (!box || !searchInput) return;
    let panel = document.getElementById("smartSearchSuggestions");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "smartSearchSuggestions";
      panel.className = "smart-search-suggestions";
      panel.hidden = true;
      panel.setAttribute("role", "listbox");
      panel.setAttribute("aria-label", "پیشنهادهای جست‌وجو");
      box.appendChild(panel);
    }
    searchInput.setAttribute("aria-controls", "smartSearchSuggestions");
    searchInput.setAttribute("aria-expanded", "false");
    searchInput.setAttribute("aria-autocomplete", "list");

    const searchPage = document.body.classList.contains("search-results-page");
    let categorySelect, publisherSelect, authorSelect, translatorSelect, yearSelect;
    if (searchPage) {
      const productsSection = document.getElementById("products");
      const heading = productsSection?.querySelector(".section-title");
      if (heading && !document.getElementById("advancedSearchFilters")) {
        const filters = document.createElement("div");
        filters.id = "advancedSearchFilters";
        filters.className = "advanced-search-filters";
        filters.innerHTML = `
          <div class="advanced-search-toolbar">
            <div class="advanced-search-toolbar-title"><strong>نتایج و مرتب‌سازی</strong><span class="advanced-search-count" id="advancedSearchCount" aria-live="polite"></span></div>
            <label class="advanced-search-sort">مرتب‌سازی<select id="searchSortMode">
              <option value="relevance">مرتبط‌ترین</option><option value="newest">جدیدترین</option>
              <option value="price-asc">ارزان‌ترین</option><option value="price-desc">گران‌ترین</option>
              <option value="popular">پرفروش‌ترین</option></select></label>
            <button type="button" id="resetAdvancedSearch">پاک‌کردن فیلترها</button>
          </div>
          <aside class="advanced-search-sidebar" aria-label="فیلترهای جست‌وجو">
            <h3>فیلتر محصولات</h3>
            <label>دسته‌بندی<select id="searchCategoryFilter"><option value="">همه دسته‌ها</option></select></label>
            <label>ناشر<select id="searchPublisherFilter"><option value="">همه ناشران</option></select></label>
            <label>نویسنده<select id="searchAuthorFilter"><option value="">همه نویسندگان</option></select></label>
            <label>مترجم<select id="searchTranslatorFilter"><option value="">همه مترجمان</option></select></label>
            <label>سال چاپ<select id="searchYearFilter"><option value="">همه سال‌ها</option></select></label>
            <div class="advanced-search-price-fields">
              <label>حداقل قیمت<input id="searchMinPrice" type="number" min="0" inputmode="numeric" placeholder="از (تومان)"></label>
              <label>حداکثر قیمت<input id="searchMaxPrice" type="number" min="0" inputmode="numeric" placeholder="تا (تومان)"></label>
            </div>
          </aside>`;
        heading.insertAdjacentElement("afterend", filters);
      }
      const optionSets = [
        ["searchCategoryFilter", [...new Set(products.map(p=>String(p.category||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fa")),"همه دسته‌ها"],
        ["searchPublisherFilter", [...new Set(products.map(p=>String(p.publisherName||p.publisher||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fa")),"همه ناشران"],
        ["searchAuthorFilter", [...new Set(products.map(p=>String(p.author||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fa")),"همه نویسندگان"],
        ["searchTranslatorFilter", [...new Set(products.map(p=>String(p.translator||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fa")),"همه مترجمان"],
        ["searchYearFilter", [...new Set(products.map(p=>String(p.publishYear||p.year||p.yearMade||"").trim()).filter(Boolean))].sort((a,b)=>b.localeCompare(a,"fa",{numeric:true})),"همه سال‌ها"]
      ];
      optionSets.forEach(([id, values, label]) => {
        const select = document.getElementById(id);
        if (select) select.innerHTML = `<option value="">${label}</option>` + values.map(v=>`<option value="${escapeHTML(v)}">${escapeHTML(v)}</option>`).join("");
      });
      categorySelect = document.getElementById("searchCategoryFilter");
      if (categorySelect && searchCategoryFilter) categorySelect.value = searchCategoryFilter;
      publisherSelect = document.getElementById("searchPublisherFilter");
      if (isPublisherBooksPage) {
        const publisherFilterLabel = publisherSelect?.closest("label");
        if (publisherFilterLabel) publisherFilterLabel.hidden = true;
      }
      authorSelect = document.getElementById("searchAuthorFilter");
      translatorSelect = document.getElementById("searchTranslatorFilter");
      yearSelect = document.getElementById("searchYearFilter");
    }

    const refreshSearchResults = () => {
      const result = getVisibleProducts();
      renderProducts(result);
      const count = document.getElementById("advancedSearchCount");
      if (count) count.textContent = `${result.length.toLocaleString("fa-IR")} محصول پیدا شد`;
      const title = document.getElementById("productsTitle");
      if (title) title.textContent = isPublisherBooksPage
        ? (searchInput.value.trim() ? `نتایج جست‌وجو در ${publisherPageName}` : `کتاب‌های ${publisherPageName}`)
        : (searchInput.value.trim() ? "نتایج جست‌وجو" : "همه محصولات فروشگاه");
    };
    const closeSuggestions = () => {
      panel.hidden = true;
      searchInput.setAttribute("aria-expanded", "false");
      activeSearchSuggestion = -1;
    };
    const chooseQuery = value => {
      const query = String(value || "").trim();
      if (!query) return;
      saveSearchHistory(query);
      closeSuggestions();
      if (!isAllProductsPage) {
        window.location.href = "search.html?q=" + encodeURIComponent(query);
        return;
      }
      searchInput.value = query;
      showingAllProducts = true;
      refreshSearchResults();
    };
    const renderSuggestions = () => {
      const query = searchInput.value.trim();
      const history = readSearchHistory();
      const matches = query.length >= 1 ? products
        .filter(p=>p.status!=="inactive" && !p.isDemoCurriculumBook)
        .map(p=>({p,score:productSearchScore(p,query)}))
        .filter(x=>x.score>=10).sort((a,b)=>b.score-a.score).slice(0,5) : [];
      const recent = !query ? history.slice(0,5).map(v=>({label:v,meta:"جست‌وجوی اخیر",kind:"history"})) : [];
      const popular = !query && !recent.length ? ["قرآن","کتاب","القراءة الراشدة","محصولات قرآنی"].map(v=>({label:v,meta:"جست‌وجوی پیشنهادی",kind:"popular"})) : [];
      const items = query ? matches : (recent.length ? recent : popular);
      if (!items.length) {
        panel.innerHTML = query ? '<div class="smart-search-empty">محصول مرتبطی پیدا نشد؛ می‌توانی عبارت دیگری را امتحان کنی.</div>' : "";
        panel.hidden = !query;
      } else if (query) {
        const allResultsUrl = `search.html?q=${encodeURIComponent(query)}`;
        panel.innerHTML = `<div class="smart-search-heading smart-search-heading-products"><strong>محصولات</strong><a class="smart-search-see-all" href="${escapeHTML(allResultsUrl)}">دیدن همه</a></div>
          <div class="smart-search-products-list">
          ${items.map(({p},i)=>`<button type="button" class="smart-search-product" data-product-id="${escapeHTML(p.id)}" role="option" aria-selected="${i===activeSearchSuggestion}">
            <span class="smart-search-product-image">${p.image ? `<img src="${escapeHTML(p.image)}" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.hidden=false">` : ""}<span ${p.image ? "hidden" : ""}>${escapeHTML(p.icon || "📦")}</span></span>
            <span class="smart-search-product-copy"><strong>${escapeHTML(p.name)}</strong></span>
            <strong class="smart-search-product-price">${formatPrice(p.price)} تومان</strong>
          </button>`).join("")}
          </div>
          <button type="button" class="smart-search-view-all" id="showAllSearchResults">مشاهده همه نتایج</button>`;
        panel.hidden = false;
      } else {
        panel.innerHTML = `${recent.length ? '<div class="smart-search-heading">جست‌وجوهای اخیر</div>' : '<div class="smart-search-heading">پیشنهادهای جست‌وجو</div>'}
          ${items.map((item,i)=>`<button type="button" class="smart-search-item" role="option" aria-selected="${i===activeSearchSuggestion}" data-search-value="${escapeHTML(item.label)}"><span class="smart-search-item-icon">${item.kind==="history"?"◷":"⌕"}</span><span><strong>${escapeHTML(item.label)}</strong><small>${escapeHTML(item.meta||"")}</small></span></button>`).join("")}
          ${recent.length ? '<button type="button" class="smart-search-clear" id="clearSearchHistory">پاک‌کردن تاریخچه</button>' : ""}`;
        panel.hidden = false;
      }
      searchInput.setAttribute("aria-expanded", String(!panel.hidden));
    };

    searchInput.addEventListener("focus", renderSuggestions);
    searchInput.addEventListener("input", () => {
      renderSuggestions();
      if (isAllProductsPage || searchPage) {
        showingAllProducts = true;
        refreshSearchResults();
      }
    });
    document.getElementById("searchSubmitBtn")?.addEventListener("click", () => chooseQuery(searchInput.value));
    searchInput.addEventListener("keydown", event => {
      const items = [...panel.querySelectorAll(".smart-search-item, .smart-search-product")];
      if (event.key === "ArrowDown" && items.length) {
        event.preventDefault(); activeSearchSuggestion = (activeSearchSuggestion+1)%items.length;
        items.forEach((el,i)=>el.setAttribute("aria-selected",String(i===activeSearchSuggestion)));
      } else if (event.key === "ArrowUp" && items.length) {
        event.preventDefault(); activeSearchSuggestion = (activeSearchSuggestion-1+items.length)%items.length;
        items.forEach((el,i)=>el.setAttribute("aria-selected",String(i===activeSearchSuggestion)));
      } else if (event.key === "Enter") {
        event.preventDefault();
        const selected = items[activeSearchSuggestion];
        chooseQuery(selected ? selected.dataset.searchValue : searchInput.value);
      } else if (event.key === "Escape") {
        closeSuggestions();
      }
      // Ctrl و Alt عمداً بازنویسی نمی‌شوند تا میانبرهای استاندارد مرورگر
      // (مثل انتخاب، کپی، جای‌گذاری و امکانات مرورگر) حفظ شوند.
    });
    panel.addEventListener("click", event => {
      const productItem = event.target.closest("[data-product-id]");
      if (productItem) {
        closeSuggestions();
        showProduct(productItem.dataset.productId);
        return;
      }
      if (event.target.closest("#showAllSearchResults")) {
        chooseQuery(searchInput.value);
        return;
      }
      const item = event.target.closest("[data-search-value]");
      if (item) chooseQuery(item.dataset.searchValue);
      if (event.target.closest("#clearSearchHistory")) {
        try { localStorage.removeItem(SEARCH_HISTORY_KEY); } catch (_) {}
        renderSuggestions();
      }
    });
    // وقتی فوکوس با Tab از کادر جست‌وجو و پیشنهادها خارج می‌شود،
    // فهرست پیشنهادها بسته می‌شود؛ حرکت طبیعی Tab دست‌نخورده می‌ماند.
    box.addEventListener("focusout", event => {
      if (!box.contains(event.relatedTarget)) closeSuggestions();
    });
    document.addEventListener("click", event => {
      if (!box.contains(event.target)) closeSuggestions();
    });

    if (searchPage) {
      const refresh = () => {
        searchCategoryFilter = categorySelect?.value || "";
        searchPublisherFilter = publisherSelect?.value || "";
        searchAuthorFilter = authorSelect?.value || "";
        searchTranslatorFilter = translatorSelect?.value || "";
        searchYearFilter = yearSelect?.value || "";
        searchMinPrice = document.getElementById("searchMinPrice")?.value || "";
        searchMaxPrice = document.getElementById("searchMaxPrice")?.value || "";
        searchSortMode = document.getElementById("searchSortMode")?.value || "relevance";
        showingAllProducts = true;
        refreshSearchResults();
      };
      [categorySelect,publisherSelect,authorSelect,translatorSelect,yearSelect,
        document.getElementById("searchMinPrice"),document.getElementById("searchMaxPrice"),
        document.getElementById("searchSortMode")].forEach(el => {
          el?.addEventListener("input", refresh);
          el?.addEventListener("change", refresh);
        });
      document.getElementById("resetAdvancedSearch")?.addEventListener("click", () => {
        searchInput.value = "";
        [categorySelect,publisherSelect,authorSelect,translatorSelect,yearSelect].forEach(el=>{if(el)el.value="";});
        ["searchMinPrice","searchMaxPrice"].forEach(id=>{const el=document.getElementById(id);if(el)el.value="";});
        const sort = document.getElementById("searchSortMode"); if(sort)sort.value="relevance";
        searchCategoryFilter=searchPublisherFilter=searchAuthorFilter=searchTranslatorFilter=searchYearFilter=searchMinPrice=searchMaxPrice="";
        searchSortMode="relevance";
        showingAllProducts=true;
        refreshSearchResults();
        closeSuggestions();
      });
      const query = new URLSearchParams(window.location.search).get("q") || "";
      if (query) searchInput.value = query;
      if (isPublisherBooksPage) {
        const productsSection = document.getElementById("products");
        const heading = productsSection?.querySelector(".section-title");
        if (heading && !productsSection.querySelector(".publisher-books-eyebrow")) {
          const eyebrow = document.createElement("span");
          eyebrow.className = "publisher-books-eyebrow";
          eyebrow.textContent = "فهرست اختصاصی ناشر";
          heading.insertAdjacentElement("beforebegin", eyebrow);
        }
        const title = document.getElementById("productsTitle");
        if (title) title.textContent = `کتاب‌های ${publisherPageName}`;
      }
      refreshSearchResults();
    }
  }


  function getHomeProducts() {
    return getVisibleProducts().slice(0, HOME_PRODUCT_LIMIT);
  }

  function renderFeaturedSections() {
    const active = products.filter((product) => product.status !== "inactive" && !product.isDemoCurriculumBook);
    const offersGrid = document.getElementById("specialOffersGrid");
    const offersSection = document.getElementById("specialOffers");
    const offersEmpty = document.getElementById("specialOffersEmpty");
    if (offersGrid) {
      const specialOffers = active.filter((product) =>
        Number(product.discountPercent) > 0 ||
        product.isSpecialOffer === true ||
        product.isSpecialOffer === "yes" ||
        product.isSpecialOffer === "true",
      );
      offersGrid.innerHTML = specialOffers
        .map((product) => createProductCard(product))
        .join("");
      if (offersEmpty) offersEmpty.hidden = specialOffers.length > 0;
      offersGrid.style.display = specialOffers.length ? "grid" : "none";
      if (offersSection) offersSection.hidden = specialOffers.length === 0;
    }

    const bestGrid = document.getElementById("bestSellersGrid");
    const bestEmpty = document.getElementById("bestSellersEmpty");
    const newGrid = document.getElementById("newProductsGrid");
    const newEmpty = document.getElementById("newProductsEmpty");
    const publishersGrid = document.getElementById("publishersGrid");

    if (bestGrid) {
      const markedBestSellers = active
        .filter(
          (product) => product.isBestSeller || Number(product.salesCount) > 0,
        )
        .sort((a, b) => Number(b.salesCount || 0) - Number(a.salesCount || 0));
      // Until sales data is available, show a small curated selection rather than an empty section.
      const bestSellers = (
        markedBestSellers.length ? markedBestSellers : active.slice(0, 3)
      ).slice(0, 3);
      bestGrid.innerHTML = bestSellers
        .map((product) => createProductCard(product))
        .join("");
      if (bestEmpty) bestEmpty.hidden = bestSellers.length > 0;
      bestGrid.style.display = bestSellers.length ? "grid" : "none";
    }

    if (newGrid) {
      const newSection = document.getElementById("newProducts");
      const newProducts = active
        .filter(
          (product) =>
            product.isNew === true ||
            product.isNew === "yes" ||
            product.isNew === "true",
        )
        .slice(0, 5);
      newGrid.innerHTML = newProducts
        .map((product) => createProductCard(product))
        .join("");
      if (newEmpty) newEmpty.hidden = newProducts.length > 0;
      newGrid.style.display = newProducts.length ? "flex" : "none";
      if (newSection) newSection.hidden = newProducts.length === 0;
    }

    if (publishersGrid) {
      let managedPublishers = [];
      try {
        const savedPublishers = JSON.parse(
          localStorage.getItem("storePublishers") || "[]",
        );
        if (Array.isArray(savedPublishers))
          managedPublishers = savedPublishers.filter(
            (publisher) => publisher && String(publisher.name || "").trim(),
          );
      } catch (error) {
        console.warn("خواندن فهرست ناشران ناموفق بود:", error);
      }

      // اگر هنوز ناشری از پنل ثبت نشده، نام ناشرهای محصولات را نمایش بده.
      if (!managedPublishers.length) {
        managedPublishers = [
          ...new Set(
            active
              .map((product) =>
                String(product.publisher || "کتاب رحمانی").trim(),
              )
              .filter(Boolean),
          ),
        ].map((name, index) => ({
          id: `fallback-${index}`,
          name,
          notes: "آثار و کتاب‌های منتخب",
        }));
      }

      publishersGrid.innerHTML = managedPublishers
        .map((publisher) => {
          const name = String(publisher.name || "").trim();
          const initial = name ? name.charAt(0) : "ن";
          const productCount = active.filter(
            (product) =>
              String(product.publisherId || "") === String(publisher.id) ||
              String(
                product.publisherName || product.publisher || "",
              ).trim() === name,
          ).length;
          const note =
            String(publisher.notes || "").trim() ||
            (productCount
              ? `${productCount.toLocaleString("fa-IR")} محصول`
              : "آثار و کتاب‌های منتخب");
          const publisherBooksUrl = `index.html?publisherId=${encodeURIComponent(String(publisher.id || ""))}&publisher=${encodeURIComponent(name)}`;
          return `<article class="publisher-card">
          <a href="${publisherBooksUrl}" class="publisher-logo publisher-logo-link" aria-label="مشاهده کتاب‌های ${escapeHTML(name)}" data-publisher-name="${escapeHTML(name)}" data-publisher-id="${escapeHTML(publisher.id || "")}">
            ${publisher.logo ? `<img src="${escapeHTML(publisher.logo)}" alt="لوگوی ${escapeHTML(name)}" loading="lazy">` : `<span>${escapeHTML(initial)}</span>`}
          </a>
          <h3>${escapeHTML(name)}</h3>
          <p>${escapeHTML(note)}</p>
          <a href="${publisherBooksUrl}" class="publisher-link" data-publisher-name="${escapeHTML(name)}" data-publisher-id="${escapeHTML(publisher.id || "")}">مشاهده کتاب‌ها</a>
        </article>`;
        })
        .join("");
    }
  }

  // اعلان حرفه‌ای افزودن/حذف علاقه‌مندی؛ در تمام صفحاتی که همین script.js را دارند فعال است.
  let favoriteAddedNoticeTimer = null;

  function showFavoriteNotice(product, isAdding) {
    let notice = document.getElementById("favoriteAddedNotice");

    if (!notice) {
      notice = document.createElement("div");
      notice.id = "favoriteAddedNotice";
      notice.className = "cart-added-notice favorite-added-notice";
      notice.setAttribute("role", "status");
      notice.setAttribute("aria-live", "polite");
      notice.setAttribute("aria-atomic", "true");

      const icon = document.createElement("span");
      icon.className = "cart-added-notice-icon favorite-added-notice-icon";
      icon.setAttribute("aria-hidden", "true");

      const heart = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      heart.setAttribute("viewBox", "0 0 24 24");
      heart.setAttribute("width", "24");
      heart.setAttribute("height", "24");
      heart.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      heart.setAttribute("stroke", "currentColor");
      heart.setAttribute("stroke-width", "2");
      heart.setAttribute("stroke-linecap", "round");
      heart.setAttribute("stroke-linejoin", "round");
      heart.classList.add("favorite-added-heart");
      const heartPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      heartPath.setAttribute("d", "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z");
      heart.appendChild(heartPath);
      icon.appendChild(heart);

      const content = document.createElement("div");
      content.className = "cart-added-notice-content";

      const title = document.createElement("strong");
      title.className = "cart-added-notice-title";

      const name = document.createElement("span");
      name.className = "cart-added-notice-product";
      content.append(title, name);

      const close = document.createElement("button");
      close.type = "button";
      close.className = "cart-added-notice-close";
      close.setAttribute("aria-label", "بستن اعلان");
      close.textContent = "×";
      close.addEventListener("click", hideFavoriteAddedNotice);

      notice.append(icon, content, close);
      document.body.appendChild(notice);
    }

    notice.classList.toggle("favorite-removed-notice", !isAdding);
    notice.classList.toggle("favorite-added-notice", isAdding);
    const heart = notice.querySelector(".favorite-added-heart");
    if (heart) heart.setAttribute("fill", isAdding ? "currentColor" : "none");

    const title = notice.querySelector(".cart-added-notice-title");
    if (title) {
      title.textContent = isAdding
        ? "به لیست علاقه‌مندی‌ها اضافه شد"
        : "از لیست علاقه‌مندی‌ها حذف شد";
    }

    const productName = notice.querySelector(".cart-added-notice-product");
    if (productName) productName.textContent = String(product.name || "محصول");

    notice.classList.remove("is-hiding", "is-visible");
    void notice.offsetWidth;
    notice.classList.add("is-visible");

    window.clearTimeout(favoriteAddedNoticeTimer);
    favoriteAddedNoticeTimer = window.setTimeout(hideFavoriteAddedNotice, 4200);
  }

  function hideFavoriteAddedNotice() {
    const notice = document.getElementById("favoriteAddedNotice");
    if (!notice) return;

    window.clearTimeout(favoriteAddedNoticeTimer);
    notice.classList.remove("is-visible");
    notice.classList.add("is-hiding");
    window.setTimeout(() => {
      if (!notice.classList.contains("is-visible")) notice.remove();
    }, 260);
  }

  function toggleFavorite(id) {
    const product = products.find((item) => String(item.id) === String(id));
    if (!product) return;

    const productId = String(product.id);
    const isAdding = !isFavorite(productId);

    favorites = isAdding
      ? [...favorites, productId]
      : favorites.filter((item) => item !== productId);

    saveFavorites();
    showFavoriteNotice(product, isAdding);

    const currentProducts = products.filter(
      (item) =>
        lastRenderedProductIds.includes(String(item.id)) &&
        item.status !== "inactive",
    );
    renderProducts(currentProducts);
    renderFavorites();
    // همگام‌سازی قلب‌ها در بخش‌های ویژه، از جمله محصولات پرفروش و جدید
    renderFeaturedSections();
  }

  // وضعیت موجودی مشترک برای کارت محصول و صفحه مشاهده محصول
  function getProductAvailability(product) {
    if (!product || product.status === "inactive") {
      return { available: false, message: "این محصول در حال حاضر در دسترس نیست." };
    }

    const inventory = readStorage("productInventory", {});
    const rawStock = product.stock ?? inventory[String(product.id)];
    if (rawStock === undefined || rawStock === null || rawStock === "") {
      return { available: true, message: "" };
    }

    const totalStock = Number(rawStock);
    if (!Number.isFinite(totalStock)) {
      return { available: true, message: "" };
    }

    const cartItem = cart.find((item) => String(item.id) === String(product.id));
    const inCart = cartItem ? Math.max(0, Number(cartItem.quantity) || 0) : 0;
    const remaining = Math.max(0, totalStock - inCart);

    return {
      available: remaining > 0,
      message: remaining > 0 ? "" : "موجودی این محصول به پایان رسیده است.",
    };
  }

  // پس از تغییر سبد خرید، وضعیت دکمه‌های همان محصول در همه کارت‌ها به‌روز می‌شود.
  function syncProductCardAvailability(productId) {
    const product = products.find((item) => String(item.id) === String(productId));
    if (!product) return;

    const state = getProductAvailability(product);
    document.querySelectorAll(`.product-card[data-id="${CSS.escape(String(productId))}"]`).forEach((card) => {
      const button = card.querySelector(".add-cart");
      if (!button) return;
      button.disabled = !state.available;
      button.textContent = state.available ? "افزودن" : "ناموجود";
      button.setAttribute("aria-label", state.available ? "افزودن به سبد خرید" : state.message || "ناموجود");
      button.classList.toggle("is-unavailable", !state.available);

    });
  }

  function createProductCard(product) {
    const id = escapeHTML(product.id);
    const name = escapeHTML(product.name);
    const category = escapeHTML(product.category);
    const description = escapeHTML(product.description);
    const icon = escapeHTML(product.icon || "📦");
    const price = formatPrice(product.price);
    const discountPercent = Math.max(0, Math.min(100, Number(product.discountPercent) || 0));
    const originalPrice = Number(product.originalPrice) || 0;
    const hasDiscount = discountPercent > 0 && originalPrice > Number(product.price || 0);
    const priceMarkup = hasDiscount
      ? `<span class="product-price-wrap"><span class="product-old-price-row"><del class="product-old-price">${formatPrice(originalPrice)} تومان</del><span class="product-discount-percent">${discountPercent.toLocaleString("fa-IR")}٪ تخفیف</span></span><strong class="product-price">${price} تومان</strong></span>`
      : `<strong class="product-price">${price} تومان</strong>`;
    const image = product.image ? escapeHTML(product.image) : "";
    const favorite = isFavorite(product.id);
    const showNewBadge =
      product.isNew === true ||
      product.isNew === "yes" ||
      product.isNew === "true";
    const availability = getProductAvailability(product);
    const imagePlaceholder = `<span class="product-image-placeholder" aria-label="تصویر محصول موجود نیست"><span class="product-image-placeholder-icon">📚</span><small>تصویر محصول</small></span>`;
    const imageHTML = image
      ? `<img src="${image}" alt="${name}" loading="lazy"
          onerror="this.style.display='none';this.nextElementSibling.style.display='flex';">
         <span class="product-image-placeholder" style="display:none" aria-label="تصویر محصول موجود نیست"><span class="product-image-placeholder-icon">📚</span><small>تصویر محصول</small></span>`
      : imagePlaceholder;

    return `
      <article class="product-card" data-id="${id}">
        <div class="product-image">
          ${showNewBadge ? '<span class="new-badge">جدید</span>' : ""}
          ${imageHTML}
          <button class="favorite-toggle ${favorite ? "is-favorite" : ""}"
            data-id="${id}" type="button"
            aria-label="${favorite ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها"}"
            aria-pressed="${favorite ? "true" : "false"}">${favorite ? "❤️" : "🤍"}</button>
        </div>
        <div class="product-info">
          <span class="product-category">${category}</span>
          <h3>${name}</h3>
          <p>${description}</p>
          <div class="product-bottom">
            ${priceMarkup}
            <div class="product-actions">
  <button class="add-cart ${availability.available ? "" : "is-unavailable"}" data-id="${id}" type="button" ${availability.available ? "" : "disabled"} aria-label="${availability.available ? "افزودن به سبد خرید" : "ناموجود"}">${availability.available ? "افزودن" : "ناموجود"}</button>
  <button class="view-product" data-id="${id}" type="button">مشاهده محصول</button>
</div>
      </article>`;
  }

  function renderProducts(list) {
    if (!productGrid) return;

    lastRenderedProductIds = Array.isArray(list)
      ? list.map((product) => String(product.id))
      : [];
    productGrid.innerHTML = "";
    const noResult = document.getElementById("noResult");

    if (!list || list.length === 0) {
      if (noResult) noResult.style.display = "block";
      productGrid.innerHTML =
        '<div class="no-result" style="display:block">محصولی پیدا نشد.</div>';
      return;
    }

    if (noResult) noResult.style.display = "none";

    list.forEach((product) => {
      productGrid.insertAdjacentHTML("beforeend", createProductCard(product));
    });
  }

  function renderFavorites() {
    const grid = document.getElementById("favoritesGrid");
    const empty = document.getElementById("favoritesEmpty");
    if (!grid) return;

    const list = products.filter((product) => isFavorite(product.id));
    grid.innerHTML = "";

    if (empty) empty.style.display = list.length ? "none" : "block";
    list.forEach((product) =>
      grid.insertAdjacentHTML("beforeend", createProductCard(product)),
    );
  }

  function showProfileFavorites() {
    const actions = document.querySelector(".profile-actions");
    const info = document.querySelector(".profile-info");
    const header = document.querySelector(".profile-header");
    const section = document.getElementById("profileFavoritesSection");

    if (!section) {
      alert("بخش علاقه‌مندی‌ها در HTML پیدا نشد.");
      return;
    }

    if (actions) actions.style.display = "none";
    if (info) info.style.display = "none";
    if (header) header.style.display = "none";

    section.style.display = "block";
    renderFavorites();
  }

  // =====================================================
  // مدیریت منوها و جابه‌جایی بین بخش‌های داشبورد
  // =====================================================

  // =====================================================
  // باشگاه مشتریان: امتیازدهی خودکار بلافاصله پس از ثبت موفق سفارش
  // =====================================================
  const LOYALTY_DEFAULTS = { enabled: true, baseAmount: 1000000, pointsPerPurchase: 1, rewardThreshold: 100, rewards: [], rules: "هر سفارش پس از ثبت موفق فقط یک‌بار امتیاز می‌گیرد." };
  function loyaltyRead(key, fallback) {
    try { const value = JSON.parse(localStorage.getItem(key)); return value == null ? fallback : value; } catch (_) { return fallback; }
  }
  function loyaltyPhone(value) {
    return String(value || "")
      .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
      .replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
      .replace(/[^0-9]/g, "")
      .replace(/^98(?=9)/, "0");
  }
  function loyaltySettings() { return { ...LOYALTY_DEFAULTS, ...(loyaltyRead("loyaltySettings", {}) || {}) }; }
  function loyaltyOrderPoints(order) {
    const settings = loyaltySettings();
    const base = Math.max(1, Number(settings.baseAmount) || 1000000);
    const each = Math.max(0, Number(settings.pointsPerPurchase) || 0);
    const amount = Number(order.subtotal ?? order.finalTotal ?? order.total ?? 0);
    return settings.enabled && amount > 0 ? Math.floor(amount / base) * each : 0;
  }
  function awardLoyaltyPoints(orderId) {
    const orders = getOrders();
    const order = orders.find(o => String(o.id) === String(orderId));
    // امتیاز بلافاصله بعد از ثبت موفق سفارش اعطا می‌شود؛ وابسته به وضعیت تکمیل سفارش نیست.
    if (!order) return false;
    const phone = loyaltyPhone(order.accountPhone || order.customerAccount?.phone || order.customer?.phone || order.phone || "");
    const historyValue = loyaltyRead("loyaltyHistory", []);
    const history = Array.isArray(historyValue) ? historyValue : [];
    const existingEntry = history.find(h => h.type === "earn" && String(h.orderId) === String(order.id));
    if (existingEntry) {
      order.loyaltyAwarded = true;
      order.loyaltyPoints = Number(existingEntry.points) || 0;
      saveOrders(orders);
      return false;
    }
    if (order.loyaltyAwarded && Number(order.loyaltyPoints) > 0) return false;
    const points = loyaltyOrderPoints(order);
    if (!phone || points <= 0) return false;
    const customersRaw = localStorage.getItem("loyaltyCustomers");
    const historyRaw = localStorage.getItem("loyaltyHistory");
    const customersValue = loyaltyRead("loyaltyCustomers", []);
    const customers = Array.isArray(customersValue) ? customersValue : [];
    let customer = customers.find(c => loyaltyPhone(c.phone) === phone);
    if (!customer) {
      customer = { phone, name: order.accountName || order.customerAccount?.name || order.customer?.name || [order.customer?.firstName, order.customer?.lastName].filter(Boolean).join(" ") || "مشتری", points: 0 };
      customers.push(customer);
    }
    customer.points = Math.max(0, Number(customer.points) || 0) + points;
    customer.name = customer.name || order.accountName || order.customerAccount?.name || order.customer?.name || "مشتری";
    history.push({ id: "earn-" + order.id, phone, type: "earn", points, orderId: order.id, description: "امتیاز خرید سفارش " + order.id, date: new Date().toISOString() });
    try {
      localStorage.setItem("loyaltyCustomers", JSON.stringify(customers));
      localStorage.setItem("loyaltyHistory", JSON.stringify(history));
    } catch (error) {
      try { if (customersRaw === null) localStorage.removeItem("loyaltyCustomers"); else localStorage.setItem("loyaltyCustomers", customersRaw); } catch (_) {}
      try { if (historyRaw === null) localStorage.removeItem("loyaltyHistory"); else localStorage.setItem("loyaltyHistory", historyRaw); } catch (_) {}
      console.error("ثبت خودکار امتیاز ناموفق بود:", error);
      return false;
    }
    order.loyaltyAwarded = true;
    order.loyaltyAwardedAt = new Date().toISOString();
    order.loyaltyPoints = points;
    try { saveOrders(orders); } catch (error) { console.error("ذخیره وضعیت امتیاز سفارش ناموفق بود:", error); }
    return true;
  }
  function syncCompletedLoyaltyOrders() {
    const orders = getOrders();
    let changed = false;
    orders.forEach(order => {
      if (!order.loyaltyAwarded) {
        if (awardLoyaltyPoints(order.id)) changed = true;
      }
    });
    return changed;
  }
  function getLoyaltyCustomer(phone) {
    const key = loyaltyPhone(phone);
    return loyaltyRead("loyaltyCustomers", []).find(c => loyaltyPhone(c.phone) === key) || { phone: key, points: 0 };
  }
  function renderLoyaltyAccount() {
    syncCompletedLoyaltyOrders();
    const phone = normalizeAccountPhone(localStorage.getItem("userPhone"));
    const customer = getLoyaltyCustomer(phone);
    const balance = document.getElementById("loyaltyPointsBalance");
    if (!balance) return;
    balance.textContent = Number(customer.points || 0).toLocaleString("fa-IR");
    const settings = loyaltySettings();
    const rewards = document.getElementById("loyaltyRewardsList");
    const requests = loyaltyRead("loyaltyRewardRequests", []).filter(r => loyaltyPhone(r.phone) === loyaltyPhone(phone));
    const history = loyaltyRead("loyaltyHistory", []).filter(h => loyaltyPhone(h.phone) === loyaltyPhone(phone)).sort((a,b) => String(b.date).localeCompare(String(a.date)));
    if (rewards) {
      const active = (settings.rewards || []).filter(r => r.active !== false);
      rewards.innerHTML = active.map(r => `<article class="loyalty-reward-card"><h4>${escapeHTML(r.name || "هدیه")}</h4><p>${escapeHTML(r.description || "")}</p><strong>${Math.max(Number(settings.rewardThreshold) || 0, Number(r.points || 0)).toLocaleString("fa-IR")} امتیاز لازم</strong><p>موجودی: ${Number(r.quantity ?? 0).toLocaleString("fa-IR")}</p><button type="button" data-loyalty-request="${escapeHTML(r.id)}" ${Number(customer.points || 0) < Math.max(Number(settings.rewardThreshold) || 0, Number(r.points || 0)) || !settings.enabled || Number(r.quantity ?? 0) <= 0 ? "disabled" : ""}>درخواست هدیه</button></article>`).join("") || '<p class="no-result">هنوز هدیه‌ای تعریف نشده است.</p>';
    }
    const requestBox = document.getElementById("loyaltyRequestsList");
    if (requestBox) requestBox.innerHTML = requests.map(r => `<div class="loyalty-list-row"><span>${escapeHTML(r.rewardName)}<small>${new Date(r.date).toLocaleDateString("fa-IR")}</small></span><strong>${escapeHTML(r.status || "در انتظار بررسی")}</strong></div>`).join("") || '<p class="no-result">درخواستی ثبت نشده است.</p>';
    const historyBox = document.getElementById("loyaltyHistoryList");
    if (historyBox) historyBox.innerHTML = history.map(h => `<div class="loyalty-list-row"><span>${escapeHTML(h.description || "تغییر امتیاز")}<small>${h.date ? new Date(h.date).toLocaleDateString("fa-IR") : ""}</small></span><strong>${h.points > 0 ? "+" : ""}${Number(h.points || 0).toLocaleString("fa-IR")} امتیاز</strong></div>`).join("") || '<p class="no-result">تاریخچه‌ای ثبت نشده است.</p>';
    const rules = document.getElementById("loyaltyRulesText"); if (rules) rules.textContent = settings.rules || LOYALTY_DEFAULTS.rules;
  }
  document.addEventListener("click", function(event) {
    const button = event.target.closest("[data-loyalty-request]");
    if (!button) return;
    const settings = loyaltySettings(); if (!settings.enabled) return;
    const phone = loyaltyPhone(localStorage.getItem("userPhone")); if (!phone) return alert("ابتدا وارد حساب کاربری شوید.");
    const reward = (settings.rewards || []).find(r => String(r.id) === String(button.dataset.loyaltyRequest)); if (!reward) return;
    if (Number(reward.quantity ?? 0) <= 0) return alert("موجودی این هدیه به پایان رسیده است.");
    const customer = getLoyaltyCustomer(phone); if (Number(customer.points || 0) < Math.max(Number(settings.rewardThreshold) || 0, Number(reward.points || 0))) return alert("امتیاز شما هنوز به حدنصاب دریافت هدیه نرسیده است.");
    const requests = loyaltyRead("loyaltyRewardRequests", []);
    if (requests.some(r => r.phone === phone && String(r.rewardId) === String(reward.id) && r.status !== "تحویل شد")) return alert("برای این هدیه یک درخواست در حال بررسی دارید.");
    const request = { id: "gift-" + Date.now(), phone, customerName: localStorage.getItem("userName") || "مشتری", rewardId: reward.id, rewardName: reward.name, points: Number(reward.points) || 0, status: "در انتظار بررسی", date: new Date().toISOString() };
    requests.push(request); localStorage.setItem("loyaltyRewardRequests", JSON.stringify(requests));
    reward.quantity = Math.max(0, Number(reward.quantity || 0) - 1); localStorage.setItem("loyaltySettings", JSON.stringify(settings));
    customer.points = Number(customer.points || 0) - request.points;
    const customers = loyaltyRead("loyaltyCustomers", []); const found = customers.find(c => loyaltyPhone(c.phone) === phone); if (found) found.points = customer.points;
    localStorage.setItem("loyaltyCustomers", JSON.stringify(customers));
    const history = loyaltyRead("loyaltyHistory", []); history.push({ id: "redeem-" + request.id, phone, type: "redeem", points: -request.points, description: "درخواست هدیه: " + reward.name, date: request.date }); localStorage.setItem("loyaltyHistory", JSON.stringify(history));
    renderLoyaltyAccount(); alert("درخواست هدیه ثبت شد و امتیاز آن کسر شد.");
  });

  function showAccountView(viewName) {
    const views = {
      dashboard: document.getElementById("accountDashboardView"),
      orders: document.getElementById("accountOrdersView"),
      orderDetails: document.getElementById("accountOrderDetailsView"),
      info: document.getElementById("accountInfoView"),
      addresses: document.getElementById("accountAddressesView"),
      favorites: document.getElementById("accountFavoritesView"),
      reviews: document.getElementById("accountReviewsView"),
      loyalty: document.getElementById("accountLoyaltyView"),
    };

    if (!views[viewName]) return;

    // نمایش بخش انتخاب‌شده و مخفی‌کردن بقیه
    Object.entries(views).forEach(([name, view]) => {
      if (!view) return;

      const isActive = name === viewName;

      view.hidden = !isActive;
      view.classList.toggle("active", isActive);
    });

    // فعال‌کردن گزینهٔ مربوط در منوی کناری
    document
      .querySelectorAll("#profileModal .account-nav-btn[data-account-view]")
      .forEach((button) => {
        button.classList.toggle(
          "active",
          button.dataset.accountView === viewName,
        );
      });

    // به‌روزرسانی اطلاعات شخصی
    if (viewName === "info") {
      const name = document.getElementById("profileUserName");
      const phone = document.getElementById("profileUserPhone");

      if (name) {
        name.textContent = localStorage.getItem("userName") || "---";
      }

      if (phone) {
        phone.textContent = localStorage.getItem("userPhone") || "---";
      }
    }

    // به‌روزرسانی سفارش‌ها
    if (viewName === "orders") {
      renderAccountOrders();
    }

    if (viewName === "loyalty") renderLoyaltyAccount();

    if (viewName === "addresses") {
      renderAddresses();
      updateDashboardAddressesCount();
    }

    // نمایش و مدیریت نظرهای ثبت‌شده توسط کاربر واردشده
    function renderAccountReviews() {
      const list = document.getElementById("accountReviewsList");
      const count = document.getElementById("myReviewsCount");
      if (!list) return;

      const currentPhone = normalizePublisherPhone(
        localStorage.getItem("userPhone"),
      );
      let reviewMap = readStorage("productReviews", {});
      if (
        !reviewMap ||
        typeof reviewMap !== "object" ||
        Array.isArray(reviewMap)
      )
        reviewMap = {};
      const mine = [];
      let assignedMissingIds = false;

      if (currentPhone) {
        Object.entries(reviewMap).forEach(([productId, reviews]) => {
          if (!Array.isArray(reviews)) return;
          reviews.forEach((review) => {
            if (
              !review ||
              normalizePublisherPhone(review.ownerPhone) !== currentPhone
            )
              return;
            // برای نظرهای متعلق به همین حساب که شناسه ندارند، شناسه پایدار می‌سازیم.
            if (!review.id) {
              review.id = `review-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
              assignedMissingIds = true;
            }
            const product = products.find(
              (item) => String(item.id) === String(productId),
            );
            mine.push({
              productId,
              review,
              productName:
                product?.name || review.productName || "محصول حذف‌شده",
            });
          });
        });
      }

      if (assignedMissingIds)
        localStorage.setItem("productReviews", JSON.stringify(reviewMap));
      if (count) count.textContent = mine.length.toLocaleString("fa-IR");

      if (!currentPhone) {
        list.innerHTML =
          '<p class="no-result">برای مشاهده و مدیریت نظرها، ابتدا وارد حساب کاربری شوید.</p>';
        return;
      }
      if (!mine.length) {
        list.innerHTML =
          '<p class="no-result">هنوز نظری با این حساب کاربری ثبت نکرده‌اید. از صفحه محصولات می‌توانید دیدگاه خود را ثبت کنید.</p>';
        return;
      }

      list.innerHTML = mine
        .slice()
        .reverse()
        .map(
          ({ productId, review, productName }) => `
      <article class="account-review-card">
        <div class="account-review-card-heading">
          <strong>${escapeHTML(productName)}</strong>
          <span class="account-review-status">${escapeHTML(review.status || "در انتظار تأیید")}</span>
        </div>
        <div class="account-review-meta">
          <span class="account-review-stars" aria-label="امتیاز ${Math.max(1, Math.min(5, Number(review.rating) || 5))} از ۵">${"★".repeat(Math.max(1, Math.min(5, Number(review.rating) || 5)))}${"☆".repeat(5 - Math.max(1, Math.min(5, Number(review.rating) || 5)))}</span>
          <small>${escapeHTML(review.date || "بدون تاریخ")}</small>
        </div>
        <p class="account-review-comment">${escapeHTML(review.comment || "")}</p>
        <form class="account-review-edit-form" data-review-edit-form="${escapeHTML(review.id)}" hidden>
          <label>متن نظر</label>
          <textarea name="comment" rows="4" maxlength="1500" required>${escapeHTML(review.comment || "")}</textarea>
          <label>امتیاز شما</label>
          <select name="rating">
            <option value="5" ${Number(review.rating) === 5 ? "selected" : ""}>۵ ستاره</option>
            <option value="4" ${Number(review.rating) === 4 ? "selected" : ""}>۴ ستاره</option>
            <option value="3" ${Number(review.rating) === 3 ? "selected" : ""}>۳ ستاره</option>
            <option value="2" ${Number(review.rating) === 2 ? "selected" : ""}>۲ ستاره</option>
            <option value="1" ${Number(review.rating) === 1 ? "selected" : ""}>۱ ستاره</option>
          </select>
          <div class="account-review-edit-actions">
            <button type="submit" class="account-review-save">ذخیره تغییرات</button>
            <button type="button" class="account-review-cancel" data-cancel-review-edit>انصراف</button>
          </div>
        </form>
        <div class="account-review-actions">
          <button type="button" class="account-review-edit" data-edit-my-review="${escapeHTML(review.id)}">ویرایش نظر</button>
          <button type="button" class="account-review-delete" data-delete-my-review="${escapeHTML(productId)}" data-review-id="${escapeHTML(review.id)}">حذف نظر</button>
        </div>
      </article>
    `,
        )
        .join("");

      // بازکردن فرم ویرایش
      list.querySelectorAll("[data-edit-my-review]").forEach((button) => {
        button.addEventListener("click", () => {
          const card = button.closest(".account-review-card");
          const form = card?.querySelector("[data-review-edit-form]");
          if (!form) return;
          form.hidden = !form.hidden;
          button.textContent = form.hidden ? "ویرایش نظر" : "بستن ویرایش";
        });
      });

      // لغو ویرایش
      list.querySelectorAll("[data-cancel-review-edit]").forEach((button) => {
        button.addEventListener("click", () => renderAccountReviews());
      });

      // ذخیره ویرایش؛ مالکیت با شماره حساب دوباره بررسی می‌شود.
      list.querySelectorAll("[data-review-edit-form]").forEach((form) => {
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          const latestPhone = normalizePublisherPhone(
            localStorage.getItem("userPhone"),
          );
          if (!latestPhone || latestPhone !== currentPhone) {
            alert("برای ویرایش این نظر باید با همان حساب کاربری وارد شوید.");
            return;
          }
          const comment = String(
            new FormData(form).get("comment") || "",
          ).trim();
          const rating = Math.max(
            1,
            Math.min(5, Number(new FormData(form).get("rating")) || 5),
          );
          if (!comment) {
            alert("متن نظر نمی‌تواند خالی باشد.");
            return;
          }
          const latestMap = readStorage("productReviews", {});
          const key = String(
            form
              .closest(".account-review-card")
              ?.querySelector("[data-delete-my-review]")?.dataset
              .deleteMyReview || "",
          );
          const entries = Array.isArray(latestMap[key]) ? latestMap[key] : [];
          const target = entries.find(
            (item) =>
              String(item.id) === String(form.dataset.reviewEditForm) &&
              normalizePublisherPhone(item.ownerPhone) === latestPhone,
          );
          if (!target) {
            alert("این نظر پیدا نشد یا متعلق به این حساب کاربری نیست.");
            renderAccountReviews();
            return;
          }
          target.comment = comment;
          target.rating = rating;
          target.status = "در انتظار تأیید";
          target.date = new Date().toLocaleDateString("fa-IR");
          localStorage.setItem("productReviews", JSON.stringify(latestMap));
          renderAccountReviews();
        });
      });

      // حذف نظر با تأیید و کنترل مالکیت
      list.querySelectorAll("[data-delete-my-review]").forEach((button) => {
        button.addEventListener("click", () => {
          if (!confirm("از حذف این نظر مطمئن هستید؟ این کار قابل بازگشت نیست."))
            return;
          const latestPhone = normalizePublisherPhone(
            localStorage.getItem("userPhone"),
          );
          if (!latestPhone || latestPhone !== currentPhone) {
            alert("برای حذف این نظر باید با همان حساب کاربری وارد شوید.");
            return;
          }
          const latestMap = readStorage("productReviews", {});
          const key = String(button.dataset.deleteMyReview);
          const entries = Array.isArray(latestMap[key]) ? latestMap[key] : [];
          const targetIndex = entries.findIndex(
            (review) =>
              String(review.id) === String(button.dataset.reviewId) &&
              normalizePublisherPhone(review.ownerPhone) === latestPhone,
          );
          if (targetIndex < 0) {
            alert("این نظر پیدا نشد یا متعلق به این حساب کاربری نیست.");
            renderAccountReviews();
            return;
          }
          entries.splice(targetIndex, 1);
          latestMap[key] = entries;
          localStorage.setItem("productReviews", JSON.stringify(latestMap));
          renderAccountReviews();
        });
      });
    }

    // به‌روزرسانی آمار پیشخوان
    if (viewName === "dashboard") {
      renderAccountDashboard();
    }

    // نمایش علاقه‌مندی‌ها
    if (viewName === "favorites") {
      renderFavorites();
    }

    // نمایش و به‌روزرسانی نظرات کاربر
    if (viewName === "reviews") {
      renderAccountReviews();
    }

    // به‌روزرسانی تعداد آدرس‌ها
    if (viewName === "addresses") {
      if (typeof updateAddressesCount === "function") {
        updateAddressesCount();
      }
    }
  }

  // بازگشت به پیشخوان
  function backToProfile() {
    showAccountView("dashboard");
  }

  // اتصال گزینه‌های منوی داشبورد
  document
    .querySelectorAll("#profileModal [data-account-view]")
    .forEach((button) => {
      button.addEventListener("click", function () {
        showAccountView(this.dataset.accountView);
      });
    });

  // دکمهٔ قدیمی نمایش علاقه‌مندی‌ها، در صورت وجود
  const showFavoritesBtn = document.getElementById("showFavoritesBtn");
  const backToProfileBtn = document.getElementById("backToProfileBtn");

  if (showFavoritesBtn) {
    showFavoritesBtn.addEventListener("click", showProfileFavorites);
  }

  if (backToProfileBtn) {
    backToProfileBtn.addEventListener("click", backToProfile);
  }

  // =====================================================
  // سبد خرید
  // =====================================================

  let cart = readAccountStorage("cart", []);
  if (!Array.isArray(cart)) cart = [];

  cart = cart.map((item) => ({
    ...item,
    quantity: Math.max(1, Number(item.quantity) || 1),
    price: Number(item.price) || 0,
  }));

  function saveCart() {
    writeAccountStorage("cart", cart);
  }

  function refreshAccountScopedData() {
    const savedFavorites = readAccountStorage("favorites", []);
    favorites = Array.isArray(savedFavorites) ? savedFavorites.map(String) : [];
    const savedCart = readAccountStorage("cart", []);
    cart = (Array.isArray(savedCart) ? savedCart : []).map((item) => ({
      ...item,
      quantity: Math.max(1, Number(item.quantity) || 1),
      price: Number(item.price) || 0,
    }));
    updateFavoritesCount();
    updateCartCount();
    renderFavorites();
    renderCart();
  }

  function updateCartCount() {
    if (!cartCount) return;

    const quantity = cart.reduce(
      (sum, item) => sum + Number(item.quantity || 0),
      0,
    );
    cartCount.textContent = quantity.toLocaleString("fa-IR");
  }

  // اعلان حرفه‌ای افزودن کالا؛ فقط پس از ذخیره موفق سبد خرید نمایش داده می‌شود.
  let cartAddedNoticeTimer = null;

  function showCartAddedNotice(product) {
    let notice = document.getElementById("cartAddedNotice");

    if (!notice) {
      notice = document.createElement("div");
      notice.id = "cartAddedNotice";
      notice.className = "cart-added-notice";
      notice.setAttribute("role", "status");
      notice.setAttribute("aria-live", "polite");
      notice.setAttribute("aria-atomic", "true");

      const icon = document.createElement("span");
      icon.className = "cart-added-notice-icon";
      icon.setAttribute("aria-hidden", "true");

      // آیکون circle-check از کتابخانه Lucide
      const checkSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      checkSvg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      checkSvg.setAttribute("width", "24");
      checkSvg.setAttribute("height", "24");
      checkSvg.setAttribute("viewBox", "0 0 24 24");
      checkSvg.setAttribute("fill", "none");
      checkSvg.setAttribute("stroke", "currentColor");
      checkSvg.setAttribute("stroke-width", "2");
      checkSvg.setAttribute("stroke-linecap", "round");
      checkSvg.setAttribute("stroke-linejoin", "round");

      const checkCircle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      checkCircle.setAttribute("cx", "12");
      checkCircle.setAttribute("cy", "12");
      checkCircle.setAttribute("r", "10");

      const checkPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      checkPath.setAttribute("d", "m16 9-5.5 5.5L8 12");
      checkSvg.append(checkCircle, checkPath);
      icon.appendChild(checkSvg);

      const content = document.createElement("div");
      content.className = "cart-added-notice-content";

      const title = document.createElement("strong");
      title.className = "cart-added-notice-title";
      title.textContent = "به سبد خرید اضافه شد";

      const name = document.createElement("span");
      name.className = "cart-added-notice-product";

      const actions = document.createElement("div");
      actions.className = "cart-added-notice-actions";

      const viewCart = document.createElement("button");
      viewCart.type = "button";
      viewCart.className = "cart-added-notice-view";
      viewCart.textContent = "مشاهده سبد خرید";
      viewCart.addEventListener("click", () => {
        hideCartAddedNotice();
        renderCart();
        openModal(cartModal);
      });

      const close = document.createElement("button");
      close.type = "button";
      close.className = "cart-added-notice-close";
      close.setAttribute("aria-label", "بستن اعلان");
      close.textContent = "×";
      close.addEventListener("click", hideCartAddedNotice);

      content.append(title, name, actions);
      actions.append(viewCart);
      notice.append(icon, content, close);
      document.body.appendChild(notice);
    }

    const productName = notice.querySelector(".cart-added-notice-product");
    if (productName) productName.textContent = String(product.name || "محصول");

    notice.classList.remove("is-hiding");
    // بازگرداندن انیمیشن ورود در نمایش‌های پشت‌سرهم
    notice.classList.remove("is-visible");
    void notice.offsetWidth;
    notice.classList.add("is-visible");

    window.clearTimeout(cartAddedNoticeTimer);
    cartAddedNoticeTimer = window.setTimeout(hideCartAddedNotice, 4200);
  }

  function hideCartAddedNotice() {
    const notice = document.getElementById("cartAddedNotice");
    if (!notice) return;

    window.clearTimeout(cartAddedNoticeTimer);
    notice.classList.remove("is-visible");
    notice.classList.add("is-hiding");
    window.setTimeout(() => {
      if (!notice.classList.contains("is-visible")) notice.remove();
    }, 260);
  }

  function addToCart(id, requestedQuantity = 1) {
    const quantityToAdd = Math.max(1, Math.floor(Number(requestedQuantity) || 1));
    const product = products.find((item) => String(item.id) === String(id));
    if (!product) return;
    if (product.status === "inactive") {
      showProductNotice("این محصول در حال حاضر ناموجود است.", "warning");
      return;
    }

    const inventory = readStorage("productInventory", {});
    const rawStock = product.stock ?? inventory[String(product.id)];
    const stock =
      rawStock === undefined || rawStock === null || rawStock === ""
        ? NaN
        : Number(rawStock);
    const existing = cart.find((item) => String(item.id) === String(id));
    const currentQuantity = existing ? Number(existing.quantity) || 0 : 0;

    if (Number.isFinite(stock) && currentQuantity + quantityToAdd > stock) {
      const remaining = Math.max(0, stock - currentQuantity);
      showProductNotice(
        remaining > 0
          ? `از این محصول فقط ${remaining.toLocaleString("fa-IR")} عدد دیگر موجود است.`
          : "موجودی این محصول به پایان رسیده است.",
        "warning",
      );
      return;
    }

    if (existing) {
      existing.quantity += quantityToAdd;
    } else {
      cart.push({
        id: product.id,
        name: product.name,
        price: Number(product.price) || 0,
        image: product.image || "",
        icon: product.icon || "📦",
        quantity: quantityToAdd,
      });
    }

    saveCart();
    updateCartCount();
    renderCart();
    syncProductCardAvailability(product.id);
    showCartAddedNotice(product);
  }

  function increaseQuantity(id) {
    const item = cart.find((product) => String(product.id) === String(id));
    if (!item) return;

    item.quantity += 1;
    saveCart();
    updateCartCount();
    renderCart();
    syncProductCardAvailability(item.id);
  }

  function decreaseQuantity(id) {
    const item = cart.find((product) => String(product.id) === String(id));
    if (!item) return;

    if (item.quantity > 1) {
      item.quantity -= 1;
    } else {
      cart = cart.filter((product) => String(product.id) !== String(id));
    }

    saveCart();
    updateCartCount();
    renderCart();
    syncProductCardAvailability(id);
  }

  function removeFromCart(id) {
    cart = cart.filter((product) => String(product.id) !== String(id));
    saveCart();
    updateCartCount();
    renderCart();
    syncProductCardAvailability(id);
  }

  function getCartTotal() {
    return cart.reduce(
      (sum, item) => sum + Number(item.price) * Number(item.quantity),
      0,
    );
  }

  function getShippingMethods() {
    const settings = getStoreSettings();
    const defaults = [
      {
        id: "pishtaz",
        name: "پست پیشتاز",
        description: "ارسال از طریق شرکت پست",
        enabled: true,
        cost: 50000,
      },
      {
        id: "postex",
        name: "پستکس (پست کتاب)",
        description: "ارسال کتاب از طریق پستکس",
        enabled: true,
        cost: 60000,
      },
      {
        id: "tapin",
        name: "تاپین",
        description: "ارسال از طریق سامانه تاپین",
        enabled: false,
        cost: 0,
      },
    ];
    const saved = Array.isArray(settings.shippingMethods)
      ? settings.shippingMethods
      : [];
    return [defaults[1], defaults[0], defaults[2]]
      .map((def) => {
        const item = saved.find(
          (x) => x && (x.id === def.id || x.name === def.name),
        );
        const legacyCost =
          def.id === "pishtaz"
            ? (settings.shippingCost ?? settings.shipping)
            : undefined;
        return {
          ...def,
          ...(item || {}),
          cost: Math.max(0, Number(item?.cost ?? legacyCost ?? def.cost) || 0),
          enabled: item ? item.enabled !== false : def.enabled,
        };
      })
      .filter((x) => x.enabled);
  }

  function getSelectedShippingMethod() {
    return (
      getShippingMethods().find(
        (x) =>
          x.name === checkoutData.shippingMethod ||
          x.id === checkoutData.shippingMethod,
      ) || null
    );
  }

  function getConfiguredShippingCost() {
    const selected = getSelectedShippingMethod();
    return selected ? selected.cost : 0;
  }

  function renderCart() {
    if (!cartModal) return;

    const box = cartModal.querySelector(".modal-box");
    if (!box) return;

    const totalQuantity = cart.reduce(
      (sum, item) => sum + Math.max(0, Number(item.quantity) || 0),
      0,
    );

    let html = `
      <div class="cart-drawer-header">
        <div class="cart-drawer-heading">
          <span class="cart-drawer-kicker">کتاب رحمانی</span>
          <h2 id="cartModalTitle">سبد خرید</h2>
          <span class="cart-drawer-count">${totalQuantity.toLocaleString("fa-IR")} کالا در سبد شما</span>
        </div>
        <button class="close-modal cart-drawer-close" data-close="cartModal"
          type="button" aria-label="بستن سبد خرید">×</button>
      </div>`;

    if (!cart.length) {
      box.innerHTML = html + `
        <div class="cart-empty-state">
          <div class="cart-empty-icon" aria-hidden="true">🛒</div>
          <strong>سبد خرید شما خالی است</strong>
          <p>هنوز محصولی به سبد خرید اضافه نکرده‌اید.</p>
          <button class="cart-continue-btn" type="button" data-go-all-products="true">
            بازگشت به فروشگاه
          </button>
        </div>`;
      return;
    }

    html += `<div class="cart-drawer-items" id="cartItems" aria-live="polite">`;

    cart.forEach((product) => {
      const itemTotal = product.price * product.quantity;
      const imageHTML = product.image
        ? `<img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}"
             class="cart-product-image"
             onerror="this.style.display='none';this.nextElementSibling.style.display='flex';">
           <span class="cart-no-image" style="display:none">${escapeHTML(product.icon || "📦")}</span>`
        : `<span class="cart-no-image">${escapeHTML(product.icon || "📦")}</span>`;

      html += `
        <article class="cart-item">
          <div class="cart-product-image-box">${imageHTML}</div>
          <div class="cart-item-info">
            <strong>${escapeHTML(product.name)}</strong>
            <span class="cart-unit-price">${formatPrice(product.price)} تومان</span>
            <div class="cart-quantity" aria-label="تغییر تعداد ${escapeHTML(product.name)}">
              <button class="quantity-btn" data-action="increase" data-id="${escapeHTML(product.id)}"
                type="button" aria-label="افزایش تعداد">+</button>
              <strong>${Number(product.quantity).toLocaleString("fa-IR")}</strong>
              <button class="quantity-btn" data-action="decrease" data-id="${escapeHTML(product.id)}"
                type="button" aria-label="کاهش تعداد">−</button>
            </div>
          </div>
          <div class="cart-item-side">
            <strong class="cart-item-total">${formatPrice(itemTotal)} تومان</strong>
            <button class="remove-cart" data-id="${escapeHTML(product.id)}"
              type="button" aria-label="حذف ${escapeHTML(product.name)} از سبد خرید">حذف</button>
          </div>
        </article>`;
    });

    html += `</div>
      <div class="cart-drawer-footer">
        <div class="cart-total">
          <span>مجموع کالاها</span>
          <strong>${formatPrice(getCartTotal())} <small>تومان</small></strong>
        </div>
        <p class="cart-drawer-shipping-note">هزینه ارسال در مرحله بعد محاسبه می‌شود.</p>
        <button class="checkout-btn" id="checkoutBtn" type="button">
          ادامه و ثبت سفارش
          <span aria-hidden="true">←</span>
        </button>
        <button class="cart-continue-btn" type="button" data-close="cartModal">
          ادامه خرید
        </button>
      </div>`;

    box.innerHTML = html;
  }

  updateCartCount();

  // =====================================================
  // جزئیات محصول
  // =====================================================

  function showProduct(id) {
    const product = products.find((item) => String(item.id) === String(id));
    if (!product) return;

    if (!productModal) {
      let fallback = document.getElementById("productFallbackModal");
      if (!fallback) {
        fallback = document.createElement("div");
        fallback.id = "productFallbackModal";
        fallback.className = "modal";
        document.body.appendChild(fallback);
      }
      fallback.innerHTML = `
        <div class="modal-box" dir="rtl">
          <button class="close-modal" type="button" aria-label="بستن پنجره">×</button>
          <h2>${escapeHTML(product.name || "جزئیات محصول")}</h2>
          <p>${escapeHTML(product.description || "توضیحات این محصول ثبت نشده است.")}</p>
          <strong class="product-fallback-price">${formatPrice(product.price)} تومان</strong>
        </div>`;
      fallback.classList.add("show");
      fallback.querySelector(".close-modal")?.addEventListener("click", () => fallback.classList.remove("show"));
      fallback.addEventListener("click", (event) => {
        if (event.target === fallback) fallback.classList.remove("show");
      });
      return;
    }

    const box = productModal.querySelector(".modal-box");
    if (!box) {
      showProductNotice("نمایش جزئیات محصول در حال حاضر امکان‌پذیر نیست.", "warning");
      return;
    }

    const esc = (value) => escapeHTML(value == null ? "" : String(value));
    // همهٔ تصاویر فقط در صفحهٔ مشاهدهٔ محصول نمایش داده می‌شوند؛ عکس اصلی همیشه اول است.
    const additionalImages = Array.isArray(product.images)
      ? product.images.filter((src) => src && src !== product.image)
      : [];
    const images = product.image
      ? [product.image, ...additionalImages]
      : additionalImages.length
        ? additionalImages
        : [""];
    const imageMarkup = (src, index) =>
      src
        ? `<img src="${esc(src)}" alt="${esc(product.name)}" ${index ? 'loading="lazy"' : ""} onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><span class="detail-image-fallback" style="display:none">${esc(product.icon || "📦")}</span>`
        : `<span class="detail-image-fallback">${esc(product.icon || "📦")}</span>`;
    // فقط کالاهای هم‌دسته نمایش داده می‌شوند؛ از دسته‌های نامرتبط استفاده نمی‌کنیم.
    const currentCategory = String(product.category || "")
      .trim()
      .toLocaleLowerCase("fa");
    const similarProducts = currentCategory
      ? products
          .filter(
            (item) =>
              String(item.id) !== String(product.id) &&
              String(item.category || "")
                .trim()
                .toLocaleLowerCase("fa") === currentCategory,
          )
      : [];
    const detailInventory = readStorage("productInventory", {});
    const detailRawStock = product.stock ?? detailInventory[String(product.id)];
    const detailStockIsKnown =
      detailRawStock !== undefined && detailRawStock !== null && detailRawStock !== "";
    const detailTotalStock = detailStockIsKnown ? Number(detailRawStock) : NaN;
    const detailCartItem = cart.find((item) => String(item.id) === String(product.id));
    const detailInCartQuantity = detailCartItem ? Math.max(0, Number(detailCartItem.quantity) || 0) : 0;
    const detailRemainingStock = Number.isFinite(detailTotalStock)
      ? Math.max(0, detailTotalStock - detailInCartQuantity)
      : NaN;
    const inStock =
      product.status !== "inactive" &&
      (!detailStockIsKnown || !Number.isFinite(detailTotalStock) || detailRemainingStock > 0);
    const unavailableMessage = product.status === "inactive"
      ? "این محصول در حال حاضر در دسترس نیست."
      : "موجودی این محصول به پایان رسیده است.";
    const publisher = product.publisherName || product.publisher || "—";
    const author = product.author || "—";
    const translator = product.translator || "—";
    const year = product.year || product.publishYear || "—";
    const cover = product.coverType || product.cover || "—";
    const pages = product.pages ?? product.pageCount ?? "—";
    const language = product.language || product.bookLanguage || "—";
    const isbn = product.isbn || product.ISBN || "—";
    const yearMade = product.yearMade || "—";
    const cut = product.cut || "—";
    const size = product.size || "—";
    const rating = product.rating || "۴٫۸";
    const reviewCount =
      product.reviewCount || product.reviewsCount || "دیدگاه‌ها";
    const category = product.category || "محصول فرهنگی";
    const productFeatures = (Array.isArray(product.features)
      ? product.features
      : String(product.features || "").split(/\r?\n/)
    )
      .map((feature) => String(feature || "").trim())
      .filter(Boolean);

    box.innerHTML = `
      <div class="product-detail-page">
        <section class="detail-top">
          <aside class="detail-buy-card">
            <div class="detail-card-product-head">
              <div class="detail-card-product-image">
                ${imageMarkup(product.image || images[0], 0)}
              </div>
              <div class="detail-card-product-content">
                <h3 class="detail-card-product-title">${esc(product.name)}</h3>
                <p class="detail-card-product-subtitle">${esc(product.author || product.publisherName || product.publisher || "کتاب رحمانی")}</p>
                <div class="detail-price ${Number(product.discountPercent) > 0 && Number(product.originalPrice) > Number(product.price) ? "has-discount" : ""}">
                  ${Number(product.discountPercent) > 0 && Number(product.originalPrice) > Number(product.price)
                    ? `<div class="detail-price-before"><del class="detail-old-price">${formatPrice(product.originalPrice)} تومان</del><span class="detail-discount-label">${Math.min(100, Number(product.discountPercent)).toLocaleString("fa-IR")}٪</span></div><strong class="detail-sale-price">${formatPrice(product.price)} <span>تومان</span></strong>`
                    : `<strong class="detail-regular-price">${formatPrice(product.price)} <span>تومان</span></strong>`}
                </div>
              </div>
            </div>
            <div class="detail-buy-divider"></div>
            <div class="detail-purchase-actions">
              <button class="detail-add-cart" id="detailAddCart" data-id="${esc(product.id)}" type="button" ${inStock ? "" : "disabled"}>
                ${inStock ? "🛒 افزودن به سبد خرید" : "ناموجود"}
              </button>
              <div class="detail-quantity" role="group" aria-label="تعداد محصول">
                <button type="button" data-detail-quantity="minus" aria-label="کم کردن تعداد">−</button>
                <output id="detailQuantity" aria-live="polite">۱</output>
                <button type="button" data-detail-quantity="plus" aria-label="زیاد کردن تعداد">+</button>
              </div>
            </div>
            <div class="detail-purchase-benefits" aria-label="مزیت‌های خرید">
              <div class="detail-benefit">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 9h18M8 13h3M8 17h2"/></svg>
                <span>ارسال بعد از<br>یک روز کاری</span>
              </div>
              <div class="detail-benefit">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg>
                <span>ارسال توسط فروشگاه<br>اولوالالباب</span>
              </div>
              <div class="detail-benefit">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 15 5l4-.2.2 4L21 12l-1.8 3.2.2 4-4-.2L12 21l-3.2-2-4 .2.2-4L3 12l2-3.2-.2-4 4 .2L12 3Z"/><path d="m8.5 12 2.2 2.2 4.8-4.8"/></svg>
                <span>اصالت و سلامت<br>فیزیکی کالا</span>
              </div>
            </div>
          </aside>

          <section class="detail-information">
            <span class="product-category">${esc(category)}</span>
            <h2>${esc(product.name)}</h2>
            <div class="detail-rating"><span>${esc(rating)}</span> <span class="detail-stars" aria-label="امتیاز">${"★".repeat(5)}</span> <span>(${esc(reviewCount)})</span></div>
            ${!inStock ? `<div class="detail-stock unavailable" role="status" aria-live="polite">${esc(unavailableMessage)}</div>` : ""}
            <section class="detail-features" aria-label="ویژگی‌های محصول">
              <h3>ویژگی‌های محصول</h3>
              ${product.featuresHtml
                ? `<div class="detail-features-rich">${sanitizeProductFeaturesHTML(product.featuresHtml)}</div>`
                : productFeatures.length
                  ? `<ul>${productFeatures.map((feature) => `<li>${esc(feature)}</li>`).join("")}</ul>`
                  : `<p class="detail-features-empty">ویژگی‌ای برای این محصول ثبت نشده است.</p>`}
            </section>
          </section>

          <section class="detail-gallery">
            <div class="detail-gallery-actions" aria-label="عملیات محصول">
              <button class="detail-favorite ${isFavorite(product.id) ? "is-favorite" : ""} favorite-toggle" data-id="${esc(product.id)}" type="button" aria-label="${isFavorite(product.id) ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها"}" aria-pressed="${isFavorite(product.id) ? "true" : "false"}"><svg xmlns="http://www.w3.org/2000/svg" width="21" height="21" viewBox="0 0 24 24" fill="${isFavorite(product.id) ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-heart preview-icon" aria-hidden="true"><path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/></svg></button>
              <button class="detail-share" type="button" data-detail-share aria-label="دریافت لینک محصول"><svg xmlns="http://www.w3.org/2000/svg" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-link preview-icon" aria-hidden="true"><path d="m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13"></path><path d="m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11"></path><path d="m9 15 6-6"></path></svg></button>
            </div>
            <div class="detail-main-image" id="detailMainImage">
              ${imageMarkup(images[0], 0)}
            </div>
            <div class="detail-thumbnails" aria-label="تصاویر دیگر محصول">
              ${images.map((src, index) => `<button type="button" class="detail-thumbnail ${index === 0 ? "active" : ""}" data-detail-image="${index}" aria-label="نمایش تصویر ${index + 1}">${imageMarkup(src, index)}</button>`).join("")}
            </div>
          </section>
        </section>

        <section class="detail-lower">
          <div class="detail-tabs" role="tablist" aria-label="اطلاعات محصول">
            <button type="button" role="tab" class="active" data-detail-tab="description">توضیحات محصول</button>
            <button type="button" role="tab" data-detail-tab="specifications">مشخصات محصول</button>
            <button type="button" role="tab" data-detail-tab="publisher">معرفی ناشر</button>
            <button type="button" role="tab" data-detail-tab="reviews">دیدگاه‌ها</button>
          </div>
          <div class="detail-tab-panel detail-description-view" id="detailTabPanel">
            <h3>توضیحات محصول</h3>
            <p>${esc(product.description || "توضیحاتی برای این محصول ثبت نشده است.")}</p>
          </div>
          <section class="detail-similar" id="detailSimilarSection">
            <div class="detail-similar-heading">
              <div class="detail-similar-heading-copy">
                <h3>محصولات مشابه</h3>
                <p>محصولات دیگری از همین دسته‌بندی</p>
              </div>
              ${similarProducts.length ? `<a class="detail-similar-all" href="all-products.html?category=${encodeURIComponent(String(product.category || ""))}">مشاهده همه</a>` : ""}
            </div>
            ${
              similarProducts.length
                ? `
              <div class="detail-similar-carousel">
                ${similarProducts.length > 4 ? `<div class="detail-similar-controls" aria-label="پیمایش محصولات مشابه"><button type="button" data-similar-scroll="prev" aria-label="محصولات قبلی"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button><button type="button" data-similar-scroll="next" aria-label="محصولات بعدی"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button></div>` : ""}
                <div class="detail-similar-track" id="detailSimilarTrack">
                ${similarProducts
                  .map(
                    (item) => `
                  <button class="detail-similar-card" type="button" data-similar-product="${esc(item.id)}">
                    <span class="detail-similar-image">${item.image ? `<img src="${esc(item.image)}" alt="${esc(item.name)}" loading="lazy" onerror="this.style.display='none';this.parentElement.textContent='${esc(item.icon || "📦")}'">` : esc(item.icon || "📦")}</span>
                    <strong>${esc(item.name)}</strong>
                    <span class="detail-similar-price">${formatPrice(item.price)} تومان</span>
                  </button>`,
                  )
                  .join("")}
                </div>
              </div>`
                : `<p class="detail-no-similar">در حال حاضر محصول دیگری از این دسته‌بندی وجود ندارد.</p>`
            }
          </section>
        </section>
      </div>
    `;

    const mainImage = box.querySelector("#detailMainImage");
    const thumbnails = box.querySelectorAll("[data-detail-image]");

    // نمایش تمام‌صفحهٔ تصویر محصول؛ یک نمایشگر مشترک برای تصویر اصلی و همهٔ تصاویر کوچک.
    let detailImageViewer = document.getElementById("detailImageViewer");
    // برای هر محصول نمایشگر تازه ساخته می‌شود تا رویدادهای محصول قبلی تکرار نشوند.
    if (detailImageViewer) detailImageViewer.remove();
    detailImageViewer = null;
    if (!detailImageViewer) {
      detailImageViewer = document.createElement("div");
      detailImageViewer.id = "detailImageViewer";
      detailImageViewer.className = "detail-image-viewer";
      detailImageViewer.setAttribute("role", "dialog");
      detailImageViewer.setAttribute("aria-modal", "true");
      detailImageViewer.setAttribute("aria-label", "نمایش تمام‌صفحهٔ تصویر محصول");
      detailImageViewer.innerHTML = `
        <div class="detail-image-viewer-tools" aria-label="ابزارهای تصویر">
          <button type="button" data-viewer-zoom-out aria-label="کوچک‌نمایی" title="کوچک‌نمایی">−</button>
          <button type="button" data-viewer-zoom-in aria-label="بزرگ‌نمایی" title="بزرگ‌نمایی">+</button>
          <button type="button" data-viewer-share aria-label="اشتراک‌گذاری تصویر" title="اشتراک‌گذاری"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4"/></svg></button>
          <button type="button" data-viewer-download aria-label="دانلود تصویر" title="دانلود"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 19v2h16v-2"/></svg></button>
          <button class="detail-image-viewer-close" type="button" aria-label="بستن تصویر" title="بستن">×</button>
        </div>
        <button class="detail-image-viewer-nav detail-image-viewer-prev" type="button" aria-label="تصویر قبلی">‹</button>
        <img class="detail-image-viewer-photo" alt="">
        <button class="detail-image-viewer-nav detail-image-viewer-next" type="button" aria-label="تصویر بعدی">›</button>
        <div class="detail-image-viewer-thumbnails" aria-label="همه تصاویر محصول"></div>
      `;
      document.body.appendChild(detailImageViewer);
      detailImageViewer.addEventListener("click", (event) => {
        if (event.target === detailImageViewer || event.target.closest(".detail-image-viewer-close")) {
          closeDetailImageViewer();
        }
      });
    }

    let detailViewerIndex = 0;
    let detailViewerZoom = 1;
    const viewerPhoto = detailImageViewer.querySelector(".detail-image-viewer-photo");
    const viewerThumbnails = detailImageViewer.querySelector(".detail-image-viewer-thumbnails");
    const validViewerImages = images.map((src, index) => ({ src, index })).filter(item => item.src);
    viewerThumbnails.innerHTML = validViewerImages.map(item => `
      <button type="button" class="detail-image-viewer-thumb" data-viewer-thumb="${item.index}" aria-label="نمایش تصویر ${item.index + 1}">
        <img src="${item.src}" alt="">
      </button>`).join("");
    const viewerPrev = detailImageViewer.querySelector(".detail-image-viewer-prev");
    const viewerNext = detailImageViewer.querySelector(".detail-image-viewer-next");
    const animateProductImage = (element) => {
      if (!element) return;
      element.classList.remove("product-image-slide-in");
      void element.offsetWidth;
      element.classList.add("product-image-slide-in");
    };
    const updateDetailViewer = () => {
      viewerPhoto.src = images[detailViewerIndex] || "";
      animateProductImage(viewerPhoto);
      viewerPhoto.alt = `${product.name || "تصویر محصول"} - تصویر ${detailViewerIndex + 1}`;
      viewerPhoto.style.transform = `scale(${detailViewerZoom})`;
      viewerPrev.hidden = viewerNext.hidden = validViewerImages.length <= 1;
      viewerThumbnails.querySelectorAll("[data-viewer-thumb]").forEach((thumb) => {
        const active = Number(thumb.dataset.viewerThumb) === detailViewerIndex;
        thumb.classList.toggle("active", active);
        if (active) thumb.setAttribute("aria-current", "true");
        else thumb.removeAttribute("aria-current");
      });
    };
    const closeDetailImageViewer = () => {
      detailImageViewer.classList.remove("show");
      document.body.classList.remove("detail-image-viewer-open");
      detailViewerZoom = 1;
      if (viewerPhoto) viewerPhoto.style.transform = "scale(1)";
    };
    const openDetailImage = (src, index = 0) => {
      if (!src || !detailImageViewer) return;
      detailViewerIndex = Math.max(0, Math.min(index, images.length - 1));
      detailViewerZoom = 1;
      updateDetailViewer();
      detailImageViewer.classList.add("show");
      document.body.classList.add("detail-image-viewer-open");
    };
    const moveDetailViewer = (direction) => {
      const validImages = images.map((src, index) => ({ src, index })).filter(item => item.src);
      if (validImages.length <= 1) return;
      const current = validImages.findIndex(item => item.index === detailViewerIndex);
      const next = validImages[(current + direction + validImages.length) % validImages.length];
      detailViewerIndex = next.index;
      detailViewerZoom = 1;
      updateDetailViewer();
    };
    viewerPrev.addEventListener("click", () => moveDetailViewer(-1));
    viewerNext.addEventListener("click", () => moveDetailViewer(1));
    viewerThumbnails.addEventListener("click", (event) => {
      const thumb = event.target.closest("[data-viewer-thumb]");
      if (!thumb) return;
      detailViewerIndex = Number(thumb.dataset.viewerThumb);
      detailViewerZoom = 1;
      updateDetailViewer();
    });
    detailImageViewer.querySelector("[data-viewer-zoom-in]").addEventListener("click", () => {
      detailViewerZoom = Math.min(3, +(detailViewerZoom + 0.25).toFixed(2)); updateDetailViewer();
    });
    detailImageViewer.querySelector("[data-viewer-zoom-out]").addEventListener("click", () => {
      detailViewerZoom = Math.max(1, +(detailViewerZoom - 0.25).toFixed(2)); updateDetailViewer();
    });
    viewerPhoto.addEventListener("dblclick", () => {
      detailViewerZoom = detailViewerZoom === 1 ? 2 : 1; updateDetailViewer();
    });
    detailImageViewer.addEventListener("wheel", (event) => {
      if (!detailImageViewer.classList.contains("show")) return;
      event.preventDefault();
      detailViewerZoom = Math.max(1, Math.min(3, +(detailViewerZoom + (event.deltaY < 0 ? 0.15 : -0.15)).toFixed(2)));
      updateDetailViewer();
    }, { passive: false });

    const getViewerImageFile = async () => {
      const response = await fetch(images[detailViewerIndex]);
      if (!response.ok) throw new Error("image fetch failed");
      const blob = await response.blob();
      const extension = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg").split("+")[0];
      return new File([blob], `ketab-rahmani-${String(product.name || "product").replace(/[^\p{L}\p{N}-]+/gu, "-")}.${extension}`, { type: blob.type || "image/jpeg" });
    };
    detailImageViewer.querySelector("[data-viewer-share]").addEventListener("click", async () => {
      const imageUrl = images[detailViewerIndex];
      try {
        if (navigator.share) {
          try {
            const file = await getViewerImageFile();
            if (!navigator.canShare || navigator.canShare({ files: [file] })) {
              await navigator.share({ files: [file], title: product.name || "تصویر محصول" });
              return;
            }
          } catch (fileError) {
            if (fileError?.name === "AbortError") return;
          }
          await navigator.share({ title: product.name || "تصویر محصول", text: "تصویر محصول از کتاب رحمانی", url: imageUrl });
        } else {
          await navigator.clipboard.writeText(imageUrl);
          showProductNotice("لینک تصویر کپی شد؛ می‌توانید آن را در پیام‌رسان ارسال کنید.", "success");
        }
      } catch (error) {
        if (error?.name !== "AbortError") showProductNotice("اشتراک‌گذاری تصویر در این مرورگر پشتیبانی نشد.", "warning");
      }
    });
    detailImageViewer.querySelector("[data-viewer-download]").addEventListener("click", async () => {
      const imageUrl = images[detailViewerIndex];
      try {
        const file = await getViewerImageFile();
        const objectUrl = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = objectUrl; link.download = file.name;
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      } catch (error) {
        const link = document.createElement("a");
        link.href = imageUrl; link.download = `ketab-rahmani-${detailViewerIndex + 1}.jpg`;
        link.target = "_blank"; link.rel = "noopener";
        document.body.appendChild(link); link.click(); link.remove();
      }
    });

    thumbnails.forEach((button) => {
      button.addEventListener("click", () => {
        const index = Number(button.dataset.detailImage);
        const src = images[index];
        if (!mainImage) return;
        const oldImage = mainImage.querySelector("img");
        const fallback = mainImage.querySelector(".detail-image-fallback");
        if (oldImage) {
          oldImage.src = src || "";
          oldImage.style.display = src ? "block" : "none";
          if (src) animateProductImage(oldImage);
        } else if (src) {
          const image = document.createElement("img");
          image.src = src;
          image.alt = product.name;
          mainImage.prepend(image);
        }
        if (fallback) fallback.style.display = src ? "none" : "flex";
        thumbnails.forEach((item) =>
          item.classList.toggle("active", item === button),
        );
        // با انتخاب هر تصویر کوچک، همان تصویر بلافاصله تمام‌صفحه باز می‌شود.
        openDetailImage(src, index);
      });
    });

    if (mainImage) {
      mainImage.addEventListener("click", (event) => {
        if (event.target.closest("button")) return;
        const activeThumbnail = box.querySelector(".detail-thumbnail.active");
        const activeIndex = activeThumbnail ? Number(activeThumbnail.dataset.detailImage) : 0;
        openDetailImage(images[activeIndex] || mainImage.querySelector("img")?.src, activeIndex);
      });
    }

    const panel = box.querySelector("#detailTabPanel");
    box.querySelectorAll("[data-detail-tab]").forEach((button) => {
      button.addEventListener("click", () => {
        const tab = button.dataset.detailTab;
        box
          .querySelectorAll(".detail-tabs [data-detail-tab]")
          .forEach((item) =>
            item.classList.toggle("active", item.dataset.detailTab === tab),
          );
        if (!panel) return;
        panel.classList.toggle("detail-description-view", tab === "description");
        if (tab === "specifications") {
          panel.innerHTML = `<h3>مشخصات محصول</h3><dl class="detail-specs detail-specs-panel"><div><dt>نویسنده:</dt><dd>${esc(author)}</dd></div><div><dt>مترجم:</dt><dd>${esc(translator)}</dd></div><div><dt>ناشر:</dt><dd>${esc(publisher)}</dd></div><div><dt>شابک:</dt><dd>${esc(isbn)}</dd></div><div><dt>سال چاپ:</dt><dd>${esc(year)}</dd></div><div><dt>سال ساخت:</dt><dd>${esc(yearMade)}</dd></div><div><dt>قطع:</dt><dd>${esc(cut)}</dd></div><div><dt>اندازه:</dt><dd>${esc(size)}</dd></div><div><dt>نوع جلد:</dt><dd>${esc(cover)}</dd></div><div><dt>تعداد صفحات:</dt><dd>${esc(pages)}</dd></div><div><dt>زبان کتاب:</dt><dd>${esc(language)}</dd></div><div><dt>دسته‌بندی:</dt><dd>${esc(category)}</dd></div></dl>`;
        } else if (tab === "publisher") {
          const publisherIntro = String(product.publisherIntro || "").trim();
          panel.innerHTML = `<h3>معرفی ناشر</h3><div class="detail-publisher-intro-text">${publisherIntro ? esc(publisherIntro).replace(/\r?\n/g, "<br>") : "معرفی‌ای برای ناشر این محصول ثبت نشده است."}</div>`;
        } else if (tab === "reviews") {
          renderProductReviews();
        } else {
          panel.innerHTML = `<h3>توضیحات محصول</h3><p>${esc(product.description || "توضیحاتی برای این محصول ثبت نشده است.")}</p>`;
        }
      });
    });

    function renderProductReviews() {
      const allReviews = readStorage("productReviews", {});
      const productReviews = Array.isArray(allReviews[String(product.id)])
        ? allReviews[String(product.id)]
        : [];
      const reviews = productReviews.filter(
        (review) => review && review.status === "تأیید شده",
      );
      const currentName = String(localStorage.getItem("userName") || "").trim();
      const currentPhone = normalizePublisherPhone(
        localStorage.getItem("userPhone"),
      );
      const signedIn = Boolean(currentName && currentPhone);
      panel.innerHTML = `
        <h3>دیدگاه‌های کاربران (${reviews.length.toLocaleString("fa-IR")})</h3>
        <div class="detail-reviews-list">
          ${
            reviews.length
              ? reviews
                  .slice()
                  .reverse()
                  .map(
                    (review) => `
            <article class="detail-review-item">
              <div class="detail-review-heading"><strong>${esc(review.name || "کاربر")}</strong><span class="detail-review-stars">${"★".repeat(Math.max(1, Math.min(5, Number(review.rating) || 5)))}${"☆".repeat(5 - Math.max(1, Math.min(5, Number(review.rating) || 5)))}</span></div>
              <p>${esc(review.comment || "")}</p>
              <small>${esc(review.date || "")}</small>
            </article>`,
                  )
                  .join("")
              : `<p class="detail-no-reviews">هنوز دیدگاه تأییدشده‌ای برای این محصول ثبت نشده است.</p>`
          }
        </div>
        ${
          signedIn
            ? `
          <form class="detail-review-form" id="detailReviewForm">
            <h4>ثبت دیدگاه شما</h4>
            <p class="detail-review-account-name">ثبت نظر با نام: <strong>${esc(currentName)}</strong></p>
            <label for="detailReviewRating">امتیاز شما</label>
            <select id="detailReviewRating" name="rating" required>
              <option value="5">۵ ستاره - عالی</option><option value="4">۴ ستاره - خوب</option><option value="3">۳ ستاره - متوسط</option><option value="2">۲ ستاره - ضعیف</option><option value="1">۱ ستاره - خیلی ضعیف</option>
            </select>
            <label for="detailReviewComment">متن دیدگاه</label>
            <textarea id="detailReviewComment" name="comment" rows="4" maxlength="1500" required placeholder="نظر خود را درباره این محصول بنویسید..."></textarea>
            <button type="submit" class="detail-review-submit">ثبت دیدگاه</button>
            <p class="detail-review-feedback" id="detailReviewFeedback" aria-live="polite"></p>
          </form>`
            : `
          <div class="detail-review-form detail-review-login-note">
            <h4>برای ثبت دیدگاه وارد حساب کاربری شوید</h4>
            <p>نام دیدگاه از اطلاعات حساب شما گرفته می‌شود.</p>
            <button type="button" class="detail-review-submit" id="detailReviewLoginBtn">ورود یا ثبت‌نام</button>
          </div>`
        }`;

      const login = panel.querySelector("#detailReviewLoginBtn");
      login?.addEventListener("click", () => {
        // فرم ورود باید روی صفحه اصلی باز شود، نه روی پنجره جزئیات محصول.
        if (!loginModal) {
          alert("فرم ورود در این صفحه پیدا نشد. صفحه را تازه‌سازی کنید.");
          return;
        }

        // ابتدا پنجره مشاهده محصول را می‌بندیم تا اسکرول داخلی آن فعال نماند.
        closeModal(productModal);

        // پنجره ورود را فرزند مستقیم body می‌کنیم تا زیر هیچ پنجره دیگری قرار نگیرد.
        if (loginModal.parentElement !== document.body) {
          document.body.appendChild(loginModal);
        }

        if (userPhone) userPhone.value = "";
        if (userName) userName.value = "";
        clearVerificationDigits();
        showRegisterStep(1);

        // بعد از بسته‌شدن پنجره محصول، خود صفحه را واقعاً به ابتدای سند می‌بریم.
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
        window.scrollTo(0, 0);

        // ورود در فریم بعدی باز می‌شود تا موقعیت اسکرول ابتدا اعمال شده باشد.
        window.requestAnimationFrame(() => {
          document.documentElement.scrollTop = 0;
          document.body.scrollTop = 0;
          window.scrollTo(0, 0);
          openModal(loginModal);
          window.setTimeout(() => userPhone?.focus(), 250);
        });
      });

      const form = panel.querySelector("#detailReviewForm");
      if (!form) return;
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const latestName = String(
          localStorage.getItem("userName") || "",
        ).trim();
        const latestPhone = normalizePublisherPhone(
          localStorage.getItem("userPhone"),
        );
        const feedback = panel.querySelector("#detailReviewFeedback");
        if (!latestName || !latestPhone || latestPhone !== currentPhone) {
          if (feedback)
            feedback.textContent =
              "نشست حساب کاربری معتبر نیست؛ دوباره وارد شوید.";
          return;
        }
        const formData = new FormData(form);
        const comment = String(formData.get("comment") || "").trim();
        const ratingValue = Math.max(
          1,
          Math.min(5, Number(formData.get("rating")) || 5),
        );
        if (!comment) {
          if (feedback) feedback.textContent = "لطفاً متن دیدگاه را وارد کنید.";
          return;
        }
        const stored = readStorage("productReviews", {});
        const reviewMap =
          stored && typeof stored === "object" && !Array.isArray(stored)
            ? stored
            : {};
        const latestReviews = Array.isArray(reviewMap[String(product.id)])
          ? reviewMap[String(product.id)]
          : [];
        latestReviews.push({
          id: `review-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          productId: String(product.id),
          ownerPhone: latestPhone,
          name: latestName,
          comment,
          rating: ratingValue,
          status: "در انتظار تأیید",
          date: new Date().toLocaleDateString("fa-IR"),
        });
        reviewMap[String(product.id)] = latestReviews;
        localStorage.setItem("productReviews", JSON.stringify(reviewMap));
        renderProductReviews();
        const success = panel.querySelector("#detailReviewFeedback");
        if (success)
          success.textContent =
            "دیدگاه شما ثبت شد و پس از بررسی مدیر نمایش داده می‌شود.";
      });
    }

    const quantityOutput = box.querySelector("#detailQuantity");
    let detailQuantity = 1;
    box.querySelectorAll("[data-detail-quantity]").forEach((button) => {
      button.addEventListener("click", () => {
        detailQuantity = Math.max(
          1,
          detailQuantity + (button.dataset.detailQuantity === "plus" ? 1 : -1),
        );
        if (quantityOutput)
          quantityOutput.textContent = detailQuantity.toLocaleString("fa-IR");
      });
    });
    const shareButton = box.querySelector("[data-detail-share]");
    if (shareButton)
      shareButton.addEventListener("click", () => showProductLink(product.id));
    box.querySelectorAll("[data-similar-product]").forEach((button) => {
      button.addEventListener("click", () =>
        showProduct(button.dataset.similarProduct),
      );
    });
    const similarTrack = box.querySelector("#detailSimilarTrack");
    box.querySelectorAll("[data-similar-scroll]").forEach((button) => {
      button.addEventListener("click", () => {
        if (!similarTrack) return;
        const direction = button.dataset.similarScroll === "next" ? -1 : 1;
        similarTrack.scrollBy({ left: direction * Math.max(220, similarTrack.clientWidth * 0.78), behavior: "smooth" });
      });
    });

    openModal(productModal);
    // شروع نوار تصاویر از ابتدای مسیر در حالت راست‌به‌چپ؛
    // بخش کوچکی از تصویر بعدی دیده می‌شود تا ادامه‌دار بودن نوار مشخص باشد.
    requestAnimationFrame(() => {
      const thumbnailStrip = box.querySelector(".detail-thumbnails");
      if (thumbnailStrip) thumbnailStrip.scrollLeft = 0;
    });
  }

  // =====================================================
  // ثبت سفارش سه‌مرحله‌ای
  // =====================================================

  function getOrders() {
    const orders = readStorage("orders", []);
    return Array.isArray(orders) ? orders : [];
  }

  // جلوگیری از پر شدن localStorage با تصاویر Base64 تکراری داخل سفارش‌ها.
  function compactOrdersForStorage(orders) {
    const clean = (value) => {
      if (Array.isArray(value)) return value.map(clean);
      if (value && typeof value === "object") {
        const result = {};
        Object.entries(value).forEach(([key, item]) => {
          // تصویرهای Base64 در سفارش لازم نیستند؛ تصویر محصول از فهرست محصولات خوانده می‌شود.
          if (/^(image|images|photo|photos|thumbnail|coverImage)$/i.test(key)) {
            if (typeof item === "string" && /^data:image\//i.test(item)) return;
            if (Array.isArray(item)) {
              result[key] = item.filter(x => typeof x === "string" && !/^data:image\//i.test(x));
              return;
            }
          }
          result[key] = clean(item);
        });
        return result;
      }
      if (typeof value === "string" && /^data:image\//i.test(value)) return "";
      return value;
    };
    return clean(Array.isArray(orders) ? orders : []);
  }

  function saveOrders(orders) {
    const compact = compactOrdersForStorage(orders);
    localStorage.setItem("orders", JSON.stringify(compact));
  }

  let checkoutStep = 1;
  let lastRenderedCheckoutStep = null;
  let checkoutData = {
    firstName: "",
    lastName: "",
    phone: "",
    province: "",
    city: "",
    address: "",
    plaque: "",
    unit: "",
    postalCode: "",
    deliveryNotes: "",
    shippingMethod: "",
  };

  function getCheckoutModalBox() {
    if (!orderInfoModal) return null;

    let box = orderInfoModal.querySelector(".modal-box");

    if (!box) {
      box = document.createElement("div");
      box.className = "modal-box";
      orderInfoModal.appendChild(box);
    }

    return box;
  }

  function openOrderInfo() {
    if (!cart.length) {
      alert("سبد خرید شما خالی است.");
      return;
    }

    if (!orderInfoModal) {
      alert(
        "فرم سفارش در HTML پیدا نشد. لطفاً مودال orderInfoModal را در صفحه نگه دارید.",
      );
      return;
    }

    checkoutStep = 1;
    lastRenderedCheckoutStep = null;

    // فرم سفارش در همان index و بین هدر و فوتر نمایش داده می‌شود؛ فایل یا صفحه جداگانه‌ای ساخته نمی‌شود.
    if (siteHeader && siteHeader.nextElementSibling !== orderInfoModal) {
      if (!checkoutModalPlaceholder) {
        checkoutModalPlaceholder = document.createComment("checkout-modal-original-position");
        orderInfoModal.parentNode.insertBefore(checkoutModalPlaceholder, orderInfoModal);
      }
      siteHeader.insertAdjacentElement("afterend", orderInfoModal);
    }
    document.body.classList.add("checkout-page-mode");

    const savedPhone = localStorage.getItem("userPhone") || "";
    checkoutData = {
      firstName: "",
      lastName: "",
      phone: savedPhone,
      province: "",
      city: "",
      address: "",
      plaque: "",
      unit: "",
      postalCode: "",
      deliveryNotes: "",
      shippingMethod: "",
    };

    renderCheckoutStep();
    openModal(orderInfoModal);
  }

  function checkoutStepsHTML() {
    return `
      <div class="checkout-steps">
        <div class="checkout-step ${checkoutStep === 1 ? "active" : ""}">۱. اطلاعات گیرنده</div>
        <div class="checkout-step ${checkoutStep === 2 ? "active" : ""}">۲. روش ارسال</div>
        <div class="checkout-step ${checkoutStep === 3 ? "active" : ""}">۳. تأیید سفارش</div>
      </div>`;
  }

  function renderCheckoutStep() {
    const box = getCheckoutModalBox();
    if (!box) return;

    if (checkoutStep === 1 && !checkoutData.address) {
      const savedAddresses = getUserAddresses();
      const defaultAddress = savedAddresses.find((address) => address.isDefault) || savedAddresses[0];
      if (defaultAddress) {
        const receiverParts = String(defaultAddress.receiver || "").trim().split(/\s+/);
        checkoutData.firstName = defaultAddress.firstName || receiverParts.shift() || "";
        checkoutData.lastName = defaultAddress.lastName || receiverParts.join(" ");
        checkoutData.phone = defaultAddress.phone || checkoutData.phone;
        checkoutData.province = defaultAddress.province || "";
        checkoutData.city = defaultAddress.city || "";
        checkoutData.address = defaultAddress.full || "";
        checkoutData.plaque = defaultAddress.plaque || "";
        checkoutData.unit = defaultAddress.unit || "";
        checkoutData.postalCode = defaultAddress.postalCode || "";
      }
    }

    let html = `
      <h2>تکمیل سفارش</h2>
      ${checkoutStepsHTML()}`;

    if (checkoutStep === 1) {
      const savedAddressesForCheckout = getUserAddresses();
      html += `
        ${savedAddressesForCheckout.length ? `
          <div class="checkout-saved-address-wrap">
            <label for="checkoutSavedAddress">انتخاب از آدرس‌های ذخیره‌شده</label>
            <select id="checkoutSavedAddress">
              <option value="">استفاده از آدرس انتخاب‌شده یا واردکردن دستی</option>
              ${savedAddressesForCheckout.map((address) => `<option value="${escapeHTML(address.id)}" ${address.isDefault ? "selected" : ""}>${escapeHTML(address.title || "آدرس")} — ${escapeHTML(address.city || "")}</option>`).join("")}
            </select>
          </div>` : ""}
        <div class="checkout-form-grid">
          <div class="checkout-field">
            <label for="checkoutFirstName">نام *</label>
            <input id="checkoutFirstName" autocomplete="given-name" value="${escapeHTML(checkoutData.firstName)}" required>
            <small class="checkout-field-error" data-checkout-error-for="checkoutFirstName" role="alert" aria-live="polite" hidden>لطفاً نام را وارد کنید.</small>
          </div>
          <div class="checkout-field">
            <label for="checkoutLastName">نام خانوادگی *</label>
            <input id="checkoutLastName" autocomplete="family-name" value="${escapeHTML(checkoutData.lastName)}" required>
            <small class="checkout-field-error" data-checkout-error-for="checkoutLastName" role="alert" aria-live="polite" hidden>لطفاً نام خانوادگی را وارد کنید.</small>
          </div>
          <div class="checkout-field full">
            <label for="checkoutPhone">شماره موبایل *</label>
            <input id="checkoutPhone" inputmode="numeric" autocomplete="tel" maxlength="11" value="${escapeHTML(checkoutData.phone)}" placeholder="09123456789" required>
            <small class="checkout-field-error" data-checkout-error-for="checkoutPhone" role="alert" aria-live="polite" hidden>شماره موبایل باید ۱۱ رقم و با 09 شروع شود.</small>
          </div>
          <div class="checkout-field">
            <label for="checkoutProvince">استان *</label>
            <select id="checkoutProvince" required>
              <option value="">انتخاب استان</option>
              ${IRAN_PROVINCES.map((province) => `<option value="${escapeHTML(province)}" ${checkoutData.province === province ? "selected" : ""}>${escapeHTML(province)}</option>`).join("")}
            </select>
            <small class="checkout-field-error" data-checkout-error-for="checkoutProvince" role="alert" aria-live="polite" hidden>لطفاً استان را انتخاب کنید.</small>
          </div>
          <div class="checkout-field">
            <label for="checkoutCity">شهر *</label>
            <select id="checkoutCity" required>
              <option value="">ابتدا استان را انتخاب کنید</option>
            </select>
            <small class="checkout-field-error" data-checkout-error-for="checkoutCity" role="alert" aria-live="polite" hidden>لطفاً شهر را انتخاب کنید.</small>
          </div>
          <div class="checkout-field full">
            <label for="checkoutAddress">آدرس کامل *</label>
            <textarea id="checkoutAddress" autocomplete="street-address" required>${escapeHTML(checkoutData.address)}</textarea>
            <small class="checkout-field-error" data-checkout-error-for="checkoutAddress" role="alert" aria-live="polite" hidden>لطفاً آدرس کامل را وارد کنید.</small>
          </div>
          <div class="checkout-field">
            <label for="checkoutPlaque">پلاک *</label>
            <input id="checkoutPlaque" value="${escapeHTML(checkoutData.plaque)}" required>
            <small class="checkout-field-error" data-checkout-error-for="checkoutPlaque" role="alert" aria-live="polite" hidden>لطفاً پلاک را وارد کنید.</small>
          </div>
          <div class="checkout-field">
            <label for="checkoutUnit">واحد (اختیاری)</label>
            <input id="checkoutUnit" value="${escapeHTML(checkoutData.unit)}">
          </div>
          <div class="checkout-field full">
            <label for="checkoutPostalCode">کد پستی ۱۰ رقمی *</label>
            <input id="checkoutPostalCode" inputmode="numeric" maxlength="10" value="${escapeHTML(checkoutData.postalCode)}" required>
            <small class="checkout-field-error" data-checkout-error-for="checkoutPostalCode" role="alert" aria-live="polite" hidden>کد پستی باید ۱۰ رقم باشد.</small>
          </div>
          <div class="checkout-field full">
            <label for="checkoutDeliveryNotes">توضیحات تحویل (اختیاری)</label>
            <textarea id="checkoutDeliveryNotes">${escapeHTML(checkoutData.deliveryNotes)}</textarea>
          </div>
        </div>
        <p class="checkout-note">موارد ستاره‌دار الزامی هستند. لطفاً اطلاعات گیرنده را دقیق وارد کنید.</p>
        <div class="checkout-actions">
          <button class="checkout-primary" id="checkoutNextStep" type="button">ادامه: انتخاب روش ارسال</button>
          <button class="checkout-secondary" data-close="orderInfoModal" type="button">انصراف</button>
        </div>`;
    }

    if (checkoutStep === 2) {
      const shippingMethods = getShippingMethods();
      if (
        !shippingMethods.some(
          (method) => method.name === checkoutData.shippingMethod,
        )
      )
        checkoutData.shippingMethod = "";
      html += `
        <h3 class="checkout-shipping-heading">انتخاب روش ارسال</h3>
        <p class="checkout-shipping-intro">روش ارسال مورد نظر خود را انتخاب کنید. هزینه ارسال به روش انتخابی شما بستگی دارد.</p>
        ${shippingMethods
          .map((method) => {
            const id = String(
              method.id ||
                (method.name === "پستکس"
                  ? "postex"
                  : method.name === "تاپین"
                    ? "tapin"
                    : "pishtaz"),
            ).toLowerCase();
            const brand = id.includes("tapin")
              ? "tapin"
              : id.includes("postex")
                ? "postex"
                : "pishtaz";
            const logo =
              brand === "tapin"
                ? '<img src="tapin.jpg" alt="لوگوی تاپین" loading="lazy"><span class="checkout-shipping-brand-name">تاپین</span>'
                : brand === "postex"
                  ? '<img src="tex.png" alt="لوگوی پستکس" loading="lazy"><span class="checkout-shipping-brand-name">پستکس</span>'
                  : '<img src="post.png" alt="لوگوی شرکت ملی پست ایران" loading="lazy"><span class="checkout-shipping-brand-name">شرکت ملی پست</span>';
            const features =
              brand === "tapin"
                ? [
                    "ارسال از طریق سامانه تاپین",
                    "امکان پیگیری مرسوله",
                    "انتخاب سرویس حمل",
                  ]
                : brand === "postex"
                  ? [
                      "ارسال با سرویس پستکس",
                      "امکان پیگیری مرسوله",
                      "انتخاب سرویس پستی",
                    ]
                  : [
                      "تحویل از طریق شرکت ملی پست",
                      "امکان رهگیری مرسوله",
                      "پوشش سراسری کشور",
                    ];
            return `
          <label class="checkout-shipping-option">
            <input type="radio" name="checkoutShipping" value="${escapeHTML(method.name)}" ${checkoutData.shippingMethod === method.name ? "checked" : ""}>
            <span class="checkout-shipping-option-content">
              <strong class="checkout-shipping-title">${escapeHTML(method.name)}</strong>
              <small class="checkout-shipping-description">${escapeHTML(method.description || "ارسال سفارش با ${escapeHTML(method.name)}")}</small>
              <span class="checkout-shipping-features">${features.map((feature) => `<span>${feature}</span>`).join("")}</span>
            </span>
            <span class="checkout-shipping-pricebox"><strong class="checkout-shipping-price">${formatPrice(method.cost)} تومان</strong><small class="checkout-shipping-price-caption">هزینه ارسال</small></span>
            <span class="checkout-shipping-brand ${brand}">${logo}</span>
          </label>`;
          })
          .join("")}
        ${shippingMethods.length ? "" : '<p class="checkout-note">در حال حاضر روش ارسالی فعال نیست. لطفاً با پشتیبانی تماس بگیرید.</p>'}
        <p class="checkout-shipping-error" id="checkoutShippingError" role="alert" aria-live="polite" hidden>لطفاً یکی از روش‌های ارسال را انتخاب کنید.</p>
        <p class="checkout-note">هزینه هر روش بر اساس تعرفه ثبت‌شده فروشگاه محاسبه می‌شود.</p>
        <div class="checkout-actions">
          <button class="checkout-primary" id="checkoutNextStep" type="button">ادامه: بررسی نهایی</button>
          <button class="checkout-secondary" id="checkoutPreviousStep" type="button">بازگشت</button>
        </div>`;
    }

    if (checkoutStep === 3) {
      const total = getCartTotal();
      const shippingCost = getConfiguredShippingCost();
      const finalTotal = total + shippingCost;
      const fullAddress = [
        checkoutData.province,
        checkoutData.city,
        checkoutData.address,
        checkoutData.plaque ? "پلاک " + checkoutData.plaque : "",
        checkoutData.unit ? "واحد " + checkoutData.unit : "",
        checkoutData.postalCode ? "کد پستی " + checkoutData.postalCode : "",
      ].filter(Boolean).join("، ");

      const reviewItemsHTML = cart.map((item) => `
        <article class="checkout-review-product">
          <div class="checkout-review-product-image">
            ${item.image ? `<img src="${escapeHTML(item.image)}" alt="${escapeHTML(item.name || "محصول")}" loading="lazy" onerror="this.style.display='none';this.parentElement.textContent='${escapeHTML(item.icon || "📦")}'">` : escapeHTML(item.icon || "📦")}
          </div>
          <div class="checkout-review-product-info">
            <strong>${escapeHTML(item.name || "محصول")}</strong>
            <span>تعداد: ${Number(item.quantity || 1).toLocaleString("fa-IR")}</span>
          </div>
          <b>${formatPrice((Number(item.price) || 0) * (Number(item.quantity) || 1))} تومان</b>
        </article>`).join("");

      html += `
        <div class="checkout-review-layout">
          <header class="checkout-review-heading">
            <span class="checkout-review-checkmark" aria-hidden="true">✓</span>
            <div>
              <h3>بررسی نهایی سفارش</h3>
              <p>لطفاً اطلاعات و کالاهای انتخاب‌شده را پیش از ثبت سفارش بررسی کنید.</p>
            </div>
          </header>

          <section class="checkout-review-card checkout-review-recipient">
            <div class="checkout-review-card-heading">
              <span class="checkout-review-icon" aria-hidden="true">♙</span>
              <h4>اطلاعات گیرنده و ارسال</h4>
              <span class="checkout-review-edit-label">آماده بررسی</span>
            </div>
            <div class="checkout-review-details-grid">
              <div class="checkout-review-detail"><small>نام گیرنده</small><strong>${escapeHTML(checkoutData.firstName)} ${escapeHTML(checkoutData.lastName)}</strong></div>
              <div class="checkout-review-detail"><small>شماره موبایل</small><strong>${escapeHTML(checkoutData.phone)}</strong></div>
              <div class="checkout-review-detail checkout-review-detail-wide"><small>نشانی تحویل</small><strong>${escapeHTML(fullAddress)}</strong></div>
              <div class="checkout-review-detail"><small>روش ارسال</small><strong>${escapeHTML(checkoutData.shippingMethod)}</strong></div>
              ${checkoutData.deliveryNotes ? `<div class="checkout-review-detail checkout-review-detail-wide"><small>توضیحات تحویل</small><strong>${escapeHTML(checkoutData.deliveryNotes)}</strong></div>` : ""}
            </div>
          </section>

          <section class="checkout-review-card checkout-review-products-card">
            <div class="checkout-review-card-heading">
              <span class="checkout-review-icon" aria-hidden="true">▤</span>
              <h4>کالاهای سفارش</h4>
              <span class="checkout-review-count">${cart.length.toLocaleString("fa-IR")} قلم</span>
            </div>
            <div class="checkout-review-products">${reviewItemsHTML}</div>
          </section>

          <section class="checkout-review-total-card">
            <div class="checkout-review-total-lines">
              <div><span>جمع کالاها</span><strong>${formatPrice(total)} تومان</strong></div>
              <div><span>هزینه ارسال (${escapeHTML(checkoutData.shippingMethod)})</span><strong>${formatPrice(shippingCost)} تومان</strong></div>
              ${loyaltySettings().enabled ? `<div><span>امتیاز احتمالی این خرید</span><strong>${loyaltyOrderPoints({ subtotal: total }).toLocaleString("fa-IR")} امتیاز</strong></div>` : ""}
            </div>
            <div class="checkout-review-grand-total"><span>مبلغ قابل پرداخت</span><strong>${formatPrice(finalTotal)} <small>تومان</small></strong></div>
          </section>

          <div class="checkout-actions checkout-review-actions">
            <button class="checkout-primary" id="confirmCheckoutOrder" type="button">تأیید و ثبت سفارش</button>
            <button class="checkout-secondary" id="checkoutPreviousStep" type="button">بازگشت و ویرایش اطلاعات</button>
          </div>
        </div>`;
    }

    // چیدمان دو ستونه: فرم در سمت راست و خلاصه سفارش در ستون کناری
    const checkoutSubtotal = getCartTotal();
    const checkoutShippingMethods = getShippingMethods();
    const selectedShippingMethod = checkoutShippingMethods.find((method) => method.name === checkoutData.shippingMethod);
    const checkoutShippingAmount = checkoutStep >= 3 ? getConfiguredShippingCost() : (selectedShippingMethod ? Math.max(0, Number(selectedShippingMethod.cost) || 0) : 0);
    const checkoutGrandTotal = checkoutSubtotal + checkoutShippingAmount;
    const checkoutItemsHTML = cart.map((item) => `
      <div class="checkout-side-item">
        <div class="checkout-side-item-product">
          <span class="checkout-side-item-image">${item.image ? `<img src="${escapeHTML(item.image)}" alt="${escapeHTML(item.name || "محصول")}" loading="lazy" onerror="this.style.display='none';this.parentElement.textContent='${escapeHTML(item.icon || "📦")}'">` : escapeHTML(item.icon || "📦")}</span>
          <div class="checkout-side-item-info">
            <strong>${escapeHTML(item.name || "محصول")}</strong>
            <small>تعداد: ${Number(item.quantity || 1).toLocaleString("fa-IR")}</small>
          </div>
        </div>
        <b>${formatPrice((Number(item.price) || 0) * (Number(item.quantity) || 1))} تومان</b>
      </div>`).join("");
    const checkoutSummaryHTML = `
      <aside class="checkout-order-sidebar">
        <details class="checkout-order-card">
          <summary class="checkout-order-card-title"><span>خلاصه سفارش</span><span class="checkout-order-count">${cart.length.toLocaleString("fa-IR")} کالا</span></summary>
          <div class="checkout-order-body">
            <div class="checkout-order-items">${checkoutItemsHTML}</div>
            <div class="checkout-order-line"><span>جمع محصولات</span><strong>${formatPrice(checkoutSubtotal)} تومان</strong></div>
            <div class="checkout-order-line checkout-shipping-line"><span>هزینه ارسال</span><strong class="checkout-shipping-value">${selectedShippingMethod || checkoutStep >= 3 ? formatPrice(checkoutShippingAmount) + " تومان" : "پس از انتخاب روش ارسال"}</strong></div>
            <div class="checkout-order-total"><span>مبلغ نهایی</span><strong>${formatPrice(checkoutGrandTotal)} تومان</strong></div>
            <p class="checkout-order-hint">هزینه ارسال پس از انتخاب روش ارسال محاسبه می‌شود.</p>
          </div>
        </details>
      </aside>`;
    box.innerHTML = `<div class="checkout-layout ${checkoutStep === 3 ? "checkout-review-page-layout" : ""}"><section class="checkout-main-content">${html}</section>${checkoutSummaryHTML}</div>`;
    const checkoutMainContent = box.querySelector(".checkout-main-content");
    if (checkoutMainContent && lastRenderedCheckoutStep !== null && lastRenderedCheckoutStep !== checkoutStep) {
      checkoutMainContent.classList.add(checkoutStep > lastRenderedCheckoutStep ? "checkout-step-slide-from-left" : "checkout-step-slide-from-right");
    }
    lastRenderedCheckoutStep = checkoutStep;
    const checkoutSummaryDetails = box.querySelector(".checkout-order-card");
    if (checkoutSummaryDetails) checkoutSummaryDetails.open = window.innerWidth > 700;

    if (checkoutStep === 1) {
      const provinceSelect = document.getElementById("checkoutProvince");
      const citySelect = document.getElementById("checkoutCity");

      populateCitySelect(citySelect, checkoutData.province, checkoutData.city);

      const savedAddressSelect = document.getElementById("checkoutSavedAddress");
      if (savedAddressSelect) {
        // همان فهرست سفارشی SVGدار استان و شهر برای آدرس‌های ذخیره‌شده
        enhanceCheckoutSearchSelect(savedAddressSelect, "آدرس ذخیره‌شده");
        savedAddressSelect.addEventListener("change", function () {
          const selectedAddress = getUserAddresses().find(
            (address) => String(address.id) === String(savedAddressSelect.value),
          );
          if (!selectedAddress) return;
          const parts = String(selectedAddress.receiver || "").trim().split(/\s+/);
          const savedFirstName = selectedAddress.firstName || parts.shift() || "";
          const savedLastName = selectedAddress.lastName || parts.join(" ");
          const setValue = (id, value) => {
            const input = document.getElementById(id);
            if (input) input.value = value || "";
          };
          setValue("checkoutFirstName", savedFirstName);
          setValue("checkoutLastName", savedLastName);
          setValue("checkoutPhone", selectedAddress.phone);
          setValue("checkoutAddress", selectedAddress.full);
          setValue("checkoutPlaque", selectedAddress.plaque);
          setValue("checkoutUnit", selectedAddress.unit);
          setValue("checkoutPostalCode", selectedAddress.postalCode);
          if (provinceSelect) {
            provinceSelect.value = selectedAddress.province || "";
            populateCitySelect(citySelect, selectedAddress.province || "", selectedAddress.city || "");
            if (refreshProvinceSearch) refreshProvinceSearch();
            if (refreshCitySearch) refreshCitySearch();
          }
        });
      }

      if (provinceSelect) {
        provinceSelect.addEventListener("change", function () {
          checkoutData.province = provinceSelect.value;
          checkoutData.city = "";
          populateCitySelect(citySelect, provinceSelect.value, "");
          if (refreshCitySearch) refreshCitySearch();
        });
      }

      const refreshProvinceSearch = enhanceCheckoutSearchSelect(provinceSelect, "استان");
      const refreshCitySearch = enhanceCheckoutSearchSelect(citySelect, "شهر");

      const checkoutRequiredFieldIds = [
        "checkoutFirstName", "checkoutLastName", "checkoutPhone",
        "checkoutProvince", "checkoutCity", "checkoutAddress",
        "checkoutPlaque", "checkoutPostalCode"
      ];
      checkoutRequiredFieldIds.forEach((fieldId) => {
        const field = document.getElementById(fieldId);
        if (!field) return;
        const clearFieldError = () => {
          const error = box.querySelector(`[data-checkout-error-for="${fieldId}"]`);
          if (error) {
            error.hidden = true;
            error.textContent = "";
          }
          field.classList.remove("checkout-input-invalid");
          field.setAttribute("aria-invalid", "false");
        };
        field.addEventListener("input", clearFieldError);
        field.addEventListener("change", clearFieldError);
      });

      const nextButton = document.getElementById("checkoutNextStep");

      if (nextButton) {
        nextButton.addEventListener("click", function () {
          const value = (id) => {
            const el = document.getElementById(id);
            return el ? el.value.trim() : "";
          };

          checkoutData.firstName = value("checkoutFirstName");
          checkoutData.lastName = value("checkoutLastName");
          checkoutData.phone = value("checkoutPhone");
          checkoutData.province = value("checkoutProvince");
          checkoutData.city = value("checkoutCity");
          checkoutData.address = value("checkoutAddress");
          checkoutData.plaque = value("checkoutPlaque");
          checkoutData.unit = value("checkoutUnit");
          checkoutData.postalCode = value("checkoutPostalCode");
          checkoutData.deliveryNotes = value("checkoutDeliveryNotes");

          checkoutData.phone = loyaltyPhone(checkoutData.phone);

          const checkoutFieldErrors = {
            checkoutFirstName: checkoutData.firstName ? "" : "لطفاً نام را وارد کنید.",
            checkoutLastName: checkoutData.lastName ? "" : "لطفاً نام خانوادگی را وارد کنید.",
            checkoutPhone: /^09\d{9}$/.test(checkoutData.phone) ? "" : "شماره موبایل باید ۱۱ رقم و با 09 شروع شود.",
            checkoutProvince: checkoutData.province ? "" : "لطفاً استان را انتخاب کنید.",
            checkoutCity: checkoutData.city ? "" : "لطفاً شهر را انتخاب کنید.",
            checkoutAddress: checkoutData.address ? "" : "لطفاً آدرس کامل را وارد کنید.",
            checkoutPlaque: checkoutData.plaque ? "" : "لطفاً پلاک را وارد کنید.",
            checkoutPostalCode: /^\d{10}$/.test(checkoutData.postalCode) ? "" : "کد پستی باید ۱۰ رقم باشد."
          };

          let firstInvalidField = null;
          Object.entries(checkoutFieldErrors).forEach(([fieldId, message]) => {
            const field = document.getElementById(fieldId);
            const error = box.querySelector(`[data-checkout-error-for="${fieldId}"]`);
            if (error) {
              error.textContent = message;
              error.hidden = !message;
            }
            if (field) {
              field.classList.toggle("checkout-input-invalid", Boolean(message));
              field.setAttribute("aria-invalid", message ? "true" : "false");
              if (message && !firstInvalidField) firstInvalidField = field;
            }
          });

          if (firstInvalidField) {
            firstInvalidField.scrollIntoView({ behavior: "smooth", block: "center" });
            firstInvalidField.focus({ preventScroll: true });
            return;
          }

          checkoutStep = 2;
          renderCheckoutStep();
        });
      }
    }

    if (checkoutStep === 2) {
      document.querySelectorAll('input[name="checkoutShipping"]').forEach((radio) => {
        radio.addEventListener("change", function () {
          checkoutData.shippingMethod = radio.value;
          const shippingError = document.getElementById("checkoutShippingError");
          if (shippingError) shippingError.hidden = true;
          box.querySelectorAll(".checkout-shipping-option").forEach((option) => option.classList.remove("checkout-shipping-option-invalid"));
          const method = getShippingMethods().find((item) => item.name === radio.value);
          const amount = method ? Math.max(0, Number(method.cost) || 0) : 0;
          const shippingValue = box.querySelector(".checkout-shipping-value");
          const totalValue = box.querySelector(".checkout-order-total strong");
          if (shippingValue) shippingValue.textContent = formatPrice(amount) + " تومان";
          if (totalValue) totalValue.textContent = formatPrice(getCartTotal() + amount) + " تومان";
        });
      });
      const nextButton = document.getElementById("checkoutNextStep");

      if (nextButton) {
        nextButton.addEventListener("click", function () {
          const selected = document.querySelector(
            'input[name="checkoutShipping"]:checked',
          );

          if (!selected) {
            const shippingError = document.getElementById("checkoutShippingError");
            if (shippingError) {
              shippingError.hidden = false;
              shippingError.scrollIntoView({ behavior: "smooth", block: "center" });
            }
            box.querySelectorAll(".checkout-shipping-option").forEach((option) => option.classList.add("checkout-shipping-option-invalid"));
            return;
          }

          checkoutData.shippingMethod = selected.value;
          checkoutStep = 3;
          renderCheckoutStep();
        });
      }

      const previousButton = document.getElementById("checkoutPreviousStep");

      if (previousButton) {
        previousButton.addEventListener("click", function () {
          checkoutStep = 1;
          renderCheckoutStep();
        });
      }
    }

    if (checkoutStep === 3) {
      const previousButton = document.getElementById("checkoutPreviousStep");

      if (previousButton) {
        previousButton.addEventListener("click", function () {
          checkoutStep = 2;
          renderCheckoutStep();
        });
      }

      const confirmButton = document.getElementById("confirmCheckoutOrder");

      if (confirmButton) {
        confirmButton.addEventListener("click", function () {
          if (confirmButton.disabled) return;
          if (!Array.isArray(cart) || !cart.length) {
            alert("سبد خرید شما خالی است.");
            closeModal(orderInfoModal);
            return;
          }

          confirmButton.disabled = true;
          confirmButton.textContent = "در حال ثبت سفارش...";

          try {
            // همه مقادیر سفارش پیش از ذخیره‌سازی یک‌بار محاسبه و اعتبارسنجی می‌شوند.
            const orders = getOrders();
            if (!Array.isArray(orders)) throw new Error("فهرست سفارش‌ها معتبر نیست.");
            const items = cart.map((item) => ({
              ...item,
              price: Math.max(0, Number(item.price) || 0),
              quantity: Math.max(1, Number(item.quantity) || 1),
            }));
            const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
            if (!Number.isFinite(subtotal) || subtotal <= 0) {
              throw new Error("مبلغ سبد خرید معتبر نیست. لطفاً کالاها را دوباره به سبد اضافه کنید.");
            }
            const shippingCost = Math.max(0, Number(getConfiguredShippingCost()) || 0);
            const finalTotal = subtotal + shippingCost;
            const orderId = Date.now();
            const customerName = `${checkoutData.firstName || ""} ${checkoutData.lastName || ""}`.trim();

            const order = {
              id: orderId,
              date: new Date().toLocaleString("fa-IR"),
              items,
              subtotal,
              shippingCost,
              shippingCostStatus: "تعرفه ثبت‌شده فروشگاه",
              total: finalTotal,
              finalTotal,
              status: "در انتظار بررسی",
              accountName: String(localStorage.getItem("userName") || "").trim(),
              accountPhone: normalizeAccountPhone(localStorage.getItem("userPhone")),
              customerAccount: {
                name: String(localStorage.getItem("userName") || "").trim(),
                phone: normalizeAccountPhone(localStorage.getItem("userPhone")),
              },
              loyaltyAwarded: false,
              loyaltyPoints: 0,
              shippingMethod: checkoutData.shippingMethod || "",
              phone: checkoutData.phone || "",
              customer: {
                firstName: checkoutData.firstName || "",
                lastName: checkoutData.lastName || "",
                name: customerName,
                phone: checkoutData.phone || "",
                province: checkoutData.province || "",
                city: checkoutData.city || "",
                address: checkoutData.address || "",
                plaque: checkoutData.plaque || "",
                unit: checkoutData.unit || "",
                postalCode: checkoutData.postalCode || "",
                deliveryNotes: checkoutData.deliveryNotes || "",
              },
              shipping: {
                method: checkoutData.shippingMethod || "",
                province: checkoutData.province || "",
                city: checkoutData.city || "",
                address: checkoutData.address || "",
                plaque: checkoutData.plaque || "",
                unit: checkoutData.unit || "",
                postalCode: checkoutData.postalCode || "",
                deliveryNotes: checkoutData.deliveryNotes || "",
              },
            };

            const accountPhoneForFirstOrder = normalizeAccountPhone(order.accountPhone);
            const isFirstAccountOrder = Boolean(accountPhoneForFirstOrder) && !orders.some((existingOrder) => {
              const existingPhone = normalizeAccountPhone(
                existingOrder.accountPhone || existingOrder.customerAccount?.phone || "",
              );
              return existingPhone === accountPhoneForFirstOrder;
            });

            orders.push(order);
            // ذخیره باید موفق شود؛ تا قبل از آن سبد خرید دست‌نخورده می‌ماند.
            saveOrders(orders);
            // نشانی فقط پس از ذخیره موفق اولین سفارش این حساب، یک‌بار ثبت می‌شود.
            if (isFirstAccountOrder) {
              try {
                saveFirstOrderAddress(order);
              } catch (addressSaveError) {
                console.warn("ذخیره خودکار آدرس سفارش اول انجام نشد:", addressSaveError);
              }
            }
            // پس از ذخیره موفق سفارش، امتیاز همان لحظه به حساب مشتری اضافه می‌شود.
            const loyaltyAwardedNow = awardLoyaltyPoints(orderId);
            localStorage.setItem("lastOrderId", String(orderId));

            closeModal(orderInfoModal);
            closeModal(cartModal);
            cart = [];
            saveCart();
            updateCartCount();
            renderCart();

            alert(
              "سفارش با موفقیت در این مرورگر ثبت شد.\n" +
              "شماره سفارش: " + orderId + "\n" +
              "جمع کالاها: " + formatPrice(subtotal) + " تومان\n" +
              "هزینه ارسال: " + formatPrice(shippingCost) + " تومان\n" +
              (loyaltyAwardedNow ? "امتیاز خرید شما هم به‌صورت خودکار ثبت شد.\n\n" : "\n") +
              "پرداخت اینترنتی در این نسخه انجام نمی‌شود."
            );
          } catch (error) {
            console.error("خطا در ثبت سفارش:", error);
            alert("ثبت سفارش انجام نشد: " + (error && error.message ? error.message : "خطای نامشخص") + "\nسبد خرید شما حفظ شده است.");
            confirmButton.disabled = false;
            confirmButton.textContent = "تأیید و ثبت سفارش";
          }
        });
      }
    }
  }

  // =====================================================
  // ورود و ثبت‌نام | کتاب رحمانی
  // =====================================================

  const registerStep1 = document.getElementById("registerStep1");
  const registerStep2 = document.getElementById("registerStep2");
  const registerStep3 = document.getElementById("registerStep3");
  const registerSuccess = document.getElementById("registerSuccess");

  const userPhone = document.getElementById("userPhone");
  const verifyCode = document.getElementById("verifyCode");
  const userName = document.getElementById("userName");

  const sendCodeBtn = document.getElementById("sendCodeBtn");
  const verifyCodeBtn = document.getElementById("verifyCodeBtn");
  const finishRegisterBtn = document.getElementById("finishRegisterBtn");

  // =====================================================
  // به‌روزرسانی سه دایره مراحل
  // =====================================================

  function updateLoginProgress(step) {
    [1, 2, 3].forEach(function (number) {
      const dot = document.getElementById("loginDot" + number);

      if (dot) {
        dot.classList.toggle("active", number <= step);
      }
    });

    [1, 2].forEach(function (number) {
      const line = document.getElementById("loginLine" + number);

      if (line) {
        line.classList.toggle("active", number < step);
      }
    });
  }

  // =====================================================
  // نمایش مرحله موردنظر
  // =====================================================

  function showRegisterStep(step) {
    if (registerStep1) {
      registerStep1.style.display = step === 1 ? "block" : "none";
    }

    if (registerStep2) {
      registerStep2.style.display = step === 2 ? "block" : "none";
    }

    if (registerStep3) {
      registerStep3.style.display = step === 3 ? "block" : "none";
    }

    if (registerSuccess) {
      registerSuccess.style.display = "none";
    }

    updateLoginProgress(step);
  }

  // =====================================================
  // شش کادر کد تأیید
  // =====================================================

  const verificationDigits = document.querySelectorAll(
    "#registerStep2 .verification-digit",
  );
  const phoneError = document.getElementById("userPhoneError");
  const nameError = document.getElementById("userNameError");
  const codeError = document.getElementById("verifyCodeError");

  function setAuthError(input, errorElement, message) {
    if (input) {
      input.classList.toggle("auth-invalid", Boolean(message));
      input.setAttribute("aria-invalid", message ? "true" : "false");
    }
    if (errorElement) errorElement.textContent = message || "";
  }

  function clearAuthError(input, errorElement) {
    setAuthError(input, errorElement, "");
  }

  function showCodeError(message) {
    verificationDigits.forEach(function (input) {
      input.classList.add("auth-invalid");
      input.setAttribute("aria-invalid", "true");
    });
    const group = document.querySelector("#registerStep2 .verification-codes");
    if (group) {
      group.classList.remove("auth-shake");
      void group.offsetWidth;
      group.classList.add("auth-shake");
    }
    if (codeError) codeError.textContent = message;
  }

  function clearCodeError() {
    verificationDigits.forEach(function (input) {
      input.classList.remove("auth-invalid");
      input.setAttribute("aria-invalid", "false");
    });
    const group = document.querySelector("#registerStep2 .verification-codes");
    group?.classList.remove("auth-shake");
    if (codeError) codeError.textContent = "";
  }

  userPhone?.addEventListener("input", function () {
    if (/^09\d{9}$/.test(this.value.trim())) clearAuthError(userPhone, phoneError);
  });
  userName?.addEventListener("input", function () {
    if (this.value.trim()) clearAuthError(userName, nameError);
  });
  verificationDigits.forEach(function (input) {
    input.addEventListener("input", function () {
      if (Array.from(verificationDigits).every(item => item.value.trim())) clearCodeError();
    });
  });

  // به‌روزرسانی کد مخفی از روی شش کادر
  function syncVerificationCode() {
    if (!verifyCode) return;

    verifyCode.value = Array.from(verificationDigits)
      .map(function (input) {
        return input.value;
      })
      .join("");
  }

  // پاک‌کردن کادرهای کد
  function clearVerificationDigits() {
    verificationDigits.forEach(function (input) {
      input.value = "";
    });

    if (verifyCode) {
      verifyCode.value = "";
    }
  }

  // حرکت خودکار، بازگشت و چسباندن کد
  verificationDigits.forEach(function (input, index) {
    input.addEventListener("input", function () {
      this.value = this.value.replace(/\D/g, "").slice(-1);

      syncVerificationCode();

      if (this.value && index < verificationDigits.length - 1) {
        verificationDigits[index + 1].focus();
      }
    });

    input.addEventListener("keydown", function (event) {
      if (event.key === "Backspace") {
        if (this.value) {
          this.value = "";
          syncVerificationCode();
          event.preventDefault();
        } else if (index > 0) {
          verificationDigits[index - 1].focus();
        }
      }

      if (event.key === "ArrowLeft" && index > 0) {
        verificationDigits[index - 1].focus();
      }

      if (event.key === "ArrowRight" && index < verificationDigits.length - 1) {
        verificationDigits[index + 1].focus();
      }
    });

    input.addEventListener("paste", function (event) {
      event.preventDefault();

      const pastedCode = (event.clipboardData || window.clipboardData)
        .getData("text")
        .replace(/\D/g, "")
        .slice(0, verificationDigits.length);

      verificationDigits.forEach(function (digitInput, digitIndex) {
        digitInput.value = pastedCode[digitIndex] || "";
      });

      syncVerificationCode();

      const nextEmpty = Array.from(verificationDigits).find(function (item) {
        return !item.value;
      });

      if (nextEmpty) {
        nextEmpty.focus();
      } else if (verificationDigits.length) {
        verificationDigits[verificationDigits.length - 1].focus();
      }
    });
  });

  // =====================================================
  // پشتیبانی از صفحه‌کلید در فرم ورود و ثبت‌نام
  // =====================================================

  // Enter در هر مرحله همان کاری را انجام می‌دهد که دکمه اصلی مرحله انجام می‌دهد.
  // Tab و میانبرهای Ctrl/Alt به رفتار طبیعی مرورگر واگذار می‌شوند.
  userPhone?.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      sendCodeBtn?.click();
    }
  });

  verificationDigits.forEach(function (input) {
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        verifyCodeBtn?.click();
      }
    });
  });

  userName?.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      finishRegisterBtn?.click();
    }
  });

  // =====================================================
  // بازکردن فرم ورود و ثبت‌نام
  // =====================================================

  if (loginBtn) {
    loginBtn.addEventListener("click", function () {
      if (!loginModal) return;

      if (userPhone) userPhone.value = "";
      if (userName) userName.value = "";
      clearAuthError(userPhone, phoneError);
      clearAuthError(userName, nameError);
      clearCodeError();

      clearVerificationDigits();
      showRegisterStep(1);
      openModal(loginModal);
    });
  }

  // =====================================================
  // مرحله اول: بررسی شماره موبایل
  // =====================================================

  if (sendCodeBtn) {
    sendCodeBtn.addEventListener("click", function () {
      const phone = userPhone ? userPhone.value.trim() : "";

      if (!/^09\d{9}$/.test(phone)) {
        setAuthError(userPhone, phoneError, phone ? "شماره موبایل معتبر نیست؛ شماره باید ۱۱ رقم و با ۰۹ شروع شود." : "لطفاً شماره موبایل خود را وارد کنید.");
        userPhone?.focus();
        return;
      }
      clearAuthError(userPhone, phoneError);

      const existingAccount = readCustomerAccounts()[normalizeAccountPhone(phone)];
      if (userName) userName.value = existingAccount?.name || "";
      clearVerificationDigits();
      showRegisterStep(2);

      // انتقال فوکوس به اولین کادر کد
      if (verificationDigits.length) {
        verificationDigits[0].focus();
      }

      clearCodeError();
    });
  }

  // =====================================================
  // مرحله دوم: بررسی کد شش‌رقمی
  // =====================================================

  if (verifyCodeBtn) {
    verifyCodeBtn.addEventListener("click", function () {
      syncVerificationCode();

      const code = verifyCode ? verifyCode.value.trim() : "";

      if (verificationDigits.length !== 6 || !/^\d{6}$/.test(code)) {
        showCodeError("لطفاً هر شش کادر کد تأیید را کامل کنید.");

        const emptyInput = Array.from(verificationDigits).find(
          function (input) {
            return !input.value.trim();
          },
        );

        if (emptyInput) {
          emptyInput.focus();
        }

        return;
      }

      // این نسخه آزمایشی است و کد پیامک واقعی را بررسی نمی‌کند.
      clearCodeError();
      showRegisterStep(3);
    });
  }

  // =====================================================
  // مرحله سوم: تکمیل ثبت‌نام
  // =====================================================

  if (finishRegisterBtn) {
    finishRegisterBtn.addEventListener("click", function () {
      const name = userName ? userName.value.trim() : "";
      const phone = userPhone ? userPhone.value.trim() : "";

      if (!name) {
        setAuthError(userName, nameError, "لطفاً نام خود را وارد کنید.");
        userName?.focus();
        return;
      }
      clearAuthError(userName, nameError);

      if (!/^09\d{9}$/.test(phone)) {
        showRegisterStep(1);
        setAuthError(userPhone, phoneError, "شماره موبایل معتبر نیست؛ شماره را دوباره بررسی کنید.");
        userPhone?.focus();
        return;
      }

      try {
        const normalizedPhone = normalizeAccountPhone(phone);
        const existingAccount = readCustomerAccounts()[normalizedPhone];
        const accountName = existingAccount?.name && !name
          ? existingAccount.name
          : name;
        if (!accountName) {
          setAuthError(userName, nameError, "برای ساخت حساب جدید، نام و نام خانوادگی را وارد کنید.");
          if (userName) userName.focus();
          return;
        }

        // شماره و نام حساب از شماره گیرنده سفارش مستقل نگهداری می‌شوند.
        localStorage.setItem("userName", accountName);
        localStorage.setItem("userPhone", normalizedPhone);
        saveCustomerAccount(accountName, normalizedPhone);
        refreshAccountScopedData();

        // به‌روزرسانی رابط کاربری حساب
        updateProfileUI();

        // نمایش پیام موفقیت
        if (registerStep1) registerStep1.style.display = "none";
        if (registerStep2) registerStep2.style.display = "none";
        if (registerStep3) registerStep3.style.display = "none";

        if (registerSuccess) {
          registerSuccess.style.display = "block";
        }

        updateLoginProgress(3);

        // بستن فرم پس از نمایش موفقیت
        window.setTimeout(function () {
          closeModal(loginModal);
        }, 1200);
      } catch (error) {
        console.error("خطا در ذخیره اطلاعات:", error);

        setAuthError(userName, nameError, "ذخیره اطلاعات انجام نشد؛ دوباره تلاش کنید.");
      }
    });
  }

  // =====================================================
  // پایان بخش ورود و ثبت‌نام
  // =====================================================

  // =====================================================
  // توابع داشبورد: آمار و سفارش‌های کاربر
  // =====================================================

  // دریافت سفارش‌های متعلق به کاربر واردشده
  function getCurrentUserOrders() {
    const phone = normalizeAccountPhone(localStorage.getItem("userPhone"));
    if (!phone) return [];

    return getOrders()
      .filter((order) => {
        const ownerPhone = normalizeAccountPhone(
          order.accountPhone || order.customerAccount?.phone || "",
        );
        if (ownerPhone) return ownerPhone === phone;
        // سفارش‌های نسخه قدیمی شناسه حساب جداگانه نداشتند؛ برای حفظ دسترسی قبلی
        // فقط همان شماره‌ای را بررسی می‌کنیم که آن زمان به‌عنوان مشتری ذخیره شده بود.
        return normalizeAccountPhone(order.customer?.phone || order.phone || "") === phone;
      })
      .sort((a, b) => {
        const idA = Number(a.id) || 0;
        const idB = Number(b.id) || 0;
        return idB - idA;
      });
  }

  // ساخت کارت مستقل برای هر سفارش در حساب کاربری
  function createAccountOrderCard(order) {
    const orderId = escapeHTML(String(order.id ?? order.orderNumber ?? "-"));
    const orderDate = escapeHTML(String(order.date || order.createdAt || "ثبت نشده"));
    const orderStatus = escapeHTML(String(order.status || "در انتظار بررسی"));
    const shippingMethod = escapeHTML(String(order.shippingMethod || order.shipping?.method || "ثبت نشده"));
    const amount = Number(order.finalTotal ?? order.total ?? order.subtotal ?? 0);
    const items = Array.isArray(order.items) ? order.items : [];
    const recipient = order.customer && typeof order.customer === "object" ? order.customer : {};
    const accountName = order.accountName || order.customerAccount?.name || "ثبت نشده";
    const accountPhone = order.accountPhone || order.customerAccount?.phone || "ثبت نشده";
    const recipientName = recipient.name || [recipient.firstName, recipient.lastName].filter(Boolean).join(" ") || "ثبت نشده";
    const recipientPhone = recipient.phone || order.shipping?.phone || order.phone || "ثبت نشده";
    const itemsText = items.length
      ? items.map((item) => {
          const name = escapeHTML(String(item.name || item.title || item.productName || "محصول"));
          const quantity = Math.max(1, Number(item.quantity) || 1);
          return `<span class="account-order-item">${name} <b>× ${quantity.toLocaleString("fa-IR")}</b></span>`;
        }).join("")
      : '<span class="account-order-empty-items">اطلاعات کالاها ثبت نشده است</span>';

    return `
      <article class="account-order-card">
        <div class="account-order-header">
          <div class="account-order-title">
            <span class="account-order-icon" aria-hidden="true">📦</span>
            <div>
              <strong>سفارش شماره ${orderId}</strong>
              <small>تاریخ ثبت: ${orderDate}</small>
            </div>
          </div>
          <span class="account-order-status">${orderStatus}</span>
        </div>
        <div class="account-order-meta">
          <p><span>نام مشتری (صاحب حساب)</span><strong>${escapeHTML(String(accountName))}</strong></p>
          <p><span>شماره مشتری</span><strong>${escapeHTML(String(accountPhone))}</strong></p>
          <p><span>نام گیرنده</span><strong>${escapeHTML(String(recipientName))}</strong></p>
          <p><span>شماره گیرنده</span><strong>${escapeHTML(String(recipientPhone))}</strong></p>
          <p><span>روش ارسال</span><strong>${shippingMethod}</strong></p>
          <p class="account-order-products-row"><span>کالاهای سفارش</span><strong class="account-order-products-value"><span class="account-order-items-list">${itemsText}</span></strong></p>
        </div>
        <div class="account-order-footer">
          <div class="account-order-total">
            <span>مبلغ ثبت‌شده</span>
            <strong>${formatPrice(Number.isFinite(amount) ? amount : 0)} تومان</strong>
          </div>
          <button type="button" class="account-order-details-btn" data-account-order-details="${orderId}">
            مشاهده جزئیات سفارش
          </button>
        </div>
      </article>
    `;
  }

  // نمایش فهرست کامل سفارش‌های کاربر
  function renderAccountOrders() {
    const ordersList = document.getElementById("accountOrdersList");

    if (!ordersList) return;

    const orders = getCurrentUserOrders();

    if (!orders.length) {
      ordersList.innerHTML = `
        <p class="no-result">
          هنوز سفارشی برای این حساب کاربری ثبت نشده است.
        </p>
      `;
      return;
    }

    ordersList.innerHTML = orders
      .map((order) => createAccountOrderCard(order))
      .join("");
  }

  // نمایش جزئیات یک سفارش متعلق به کاربر واردشده
  let currentAccountOrderId = "";

  function getAccountOrderCustomer(order) {
    return order.customer || order.shipping || order.delivery || {};
  }

  // نوار پیشرفت سفارش بر اساس همان وضعیت ذخیره‌شده در سفارش
  function renderAccountOrderTracking(order) {
    const rawStatus = String(order?.status || "در انتظار بررسی")
      .normalize("NFKC")
      .replace(/[يى]/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/[\u200c\s]+/g, " ")
      .trim();

    const steps = ["ثبت سفارش", "تأیید سفارش", "آماده‌سازی", "ارسال‌شده", "تحویل‌شده"];
    const normalized = rawStatus.replace(/\s/g, "");
    let current = 1;
    if (normalized.includes("پرداخت")) current = 0;
    else if (normalized.includes("بررسی")) current = 1;
    else if (normalized.includes("پردازش") || normalized.includes("آماده")) current = 2;
    else if (normalized.includes("ارسال")) current = 3;
    else if (normalized.includes("تکمیل") || normalized.includes("تحویل")) current = 4;

    return `
      <section class="account-order-tracking" aria-label="مراحل پیگیری سفارش">
        <h3>🚚 پیگیری مراحل سفارش</h3>
        <div class="account-order-track-steps">
          ${steps.map((step, index) => {
            const state = index < current ? "done" : index === current ? "current" : "upcoming";
            const symbol = index < current ? "✓" : String(index + 1);
            return `<div class="account-order-track-step ${state}">
              <span class="account-order-track-marker">${symbol}</span>
              <span class="account-order-track-label">${step}</span>
            </div>`;
          }).join("")}
        </div>
        <p class="account-order-track-caption">وضعیت فعلی: <strong>${escapeHTML(rawStatus)}</strong></p>
      </section>`;
  }

  function showAccountOrderDetails(orderId) {
    const order = getCurrentUserOrders().find(
      (item) => String(item.id ?? item.orderNumber ?? "") === String(orderId),
    );
    if (!order) {
      alert("این سفارش پیدا نشد یا متعلق به حساب کاربری شما نیست.");
      return;
    }

    currentAccountOrderId = String(order.id ?? order.orderNumber ?? orderId);
    const customer = getAccountOrderCustomer(order);
    const items = Array.isArray(order.items) ? order.items : [];
    const itemRows = items.length
      ? items.map((item, index) => {
          const name = escapeHTML(String(item.name || item.title || item.productName || "محصول"));
          const qty = Math.max(1, Number(item.quantity) || 1);
          const price = Number(item.price ?? item.unitPrice ?? item.finalPrice ?? 0) || 0;
          return `<tr><td>${(index + 1).toLocaleString("fa-IR")}</td><td>${name}</td><td>${qty.toLocaleString("fa-IR")}</td><td>${formatPrice(price)} تومان</td><td>${formatPrice(price * qty)} تومان</td></tr>`;
        }).join("")
      : `<tr><td colspan="5">اطلاعات کالاهای این سفارش ثبت نشده است.</td></tr>`;

    const subtotal = Number(order.subtotal ?? order.itemsTotal ?? 0) || items.reduce(
      (sum, item) => sum + (Number(item.price ?? item.unitPrice ?? 0) || 0) * Math.max(1, Number(item.quantity) || 1), 0
    );
    const shippingCost = Number(order.shippingCost ?? order.deliveryCost ?? 0) || 0;
    const total = Number(order.finalTotal ?? order.total ?? order.grandTotal ?? (subtotal + shippingCost)) || 0;
    const safe = (value) => escapeHTML(String(value ?? "").trim() || "ثبت نشده");
    const address = [customer.address, customer.plaque ? `پلاک ${customer.plaque}` : "", customer.unit ? `واحد ${customer.unit}` : ""].filter(Boolean).join("، ");

    const content = document.getElementById("accountOrderDetailsContent");
    const subtitle = document.getElementById("accountOrderDetailsSubtitle");
    if (subtitle) subtitle.textContent = `شماره سفارش ${currentAccountOrderId} · ${order.date || order.createdAt || "تاریخ ثبت نشده"}`;
    if (content) {
      content.innerHTML = `
        ${renderAccountOrderTracking(order)}
        <div class="account-panel account-order-detail-panel">
          <h3>🛍️ محصولات سفارش</h3>
          <div class="account-order-table-wrap">
            <table class="account-order-table">
              <thead><tr><th>ردیف</th><th>محصول</th><th>تعداد</th><th>قیمت واحد</th><th>جمع</th></tr></thead>
              <tbody>${itemRows}</tbody>
            </table>
          </div>
          <div class="account-order-totals">
            <p><span>جمع محصولات</span><strong>${formatPrice(subtotal)} تومان</strong></p>
            <p><span>هزینه ارسال</span><strong>${formatPrice(shippingCost)} تومان</strong></p>
            <p class="grand-total"><span>مبلغ نهایی</span><strong>${formatPrice(total)} تومان</strong></p>
          </div>
        </div>
        <div class="account-panel account-order-detail-panel">
          <h3>👤 اطلاعات حساب مشتری</h3>
          <div class="account-order-info-grid">
            <div><small>نام مشتری (صاحب حساب)</small><strong>${safe(order.accountName || order.customerAccount?.name || "")}</strong></div>
            <div><small>شماره مشتری (شماره حساب)</small><strong>${safe(order.accountPhone || order.customerAccount?.phone || "")}</strong></div>
          </div>
        </div>
        <div class="account-panel account-order-detail-panel">
          <h3>📍 اطلاعات گیرنده و ارسال</h3>
          <div class="account-order-info-grid">
            <div><small>نام گیرنده</small><strong>${safe(customer.name || [customer.firstName, customer.lastName].filter(Boolean).join(" "))}</strong></div>
            <div><small>شماره گیرنده</small><strong>${safe(customer.phone || order.shipping?.phone || order.phone)}</strong></div>
            <div><small>استان</small><strong>${safe(customer.province)}</strong></div>
            <div><small>شهر</small><strong>${safe(customer.city)}</strong></div>
            <div class="wide"><small>آدرس</small><strong>${safe(address)}</strong></div>
            <div><small>کد پستی</small><strong>${safe(customer.postalCode)}</strong></div>
            <div><small>روش ارسال</small><strong>${safe(order.shippingMethod || order.shipping?.method)}</strong></div>
            <div class="wide"><small>توضیحات سفارش</small><strong>${safe(customer.deliveryNotes || order.notes)}</strong></div>
          </div>
        </div>`;
    }
    showAccountView("orderDetails");
  }

  function printAccountOrderInvoice() {
    const order = getCurrentUserOrders().find(
      (item) => String(item.id ?? item.orderNumber ?? "") === currentAccountOrderId,
    );
    if (!order) return;
    const customer = getAccountOrderCustomer(order);
    const items = Array.isArray(order.items) ? order.items : [];
    const esc = (value) => escapeHTML(String(value ?? "ثبت نشده"));
    const rows = items.map((item, index) => {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const price = Number(item.price ?? item.unitPrice ?? item.finalPrice ?? 0) || 0;
      return `<tr><td>${index + 1}</td><td>${esc(item.name || item.title || item.productName || "محصول")}</td><td>${qty}</td><td>${formatPrice(price)}</td><td>${formatPrice(price * qty)}</td></tr>`;
    }).join("");
    const subtotal = Number(order.subtotal ?? order.itemsTotal ?? 0) || items.reduce((sum, item) => sum + (Number(item.price ?? item.unitPrice ?? 0) || 0) * Math.max(1, Number(item.quantity) || 1), 0);
    const shippingCost = Number(order.shippingCost ?? order.deliveryCost ?? 0) || 0;
    const total = Number(order.finalTotal ?? order.total ?? order.grandTotal ?? (subtotal + shippingCost)) || 0;
    const w = window.open("", "_blank", "width=900,height=750");
    if (!w) {
      alert("پنجره فاکتور باز نشد؛ اجازه بازشدن پنجره‌های جدید را بده.");
      return;
    }
    w.document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>فاکتور سفارش ${esc(currentAccountOrderId)}</title><style>body{font-family:Tahoma,Arial,sans-serif;margin:30px;color:#263238}h1{color:#12857f}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{border:1px solid #ddd;padding:10px;text-align:right}th{background:#e5f8f6}.total{text-align:left;font-size:18px;font-weight:bold;margin-top:20px}.muted{color:#667}</style></head><body><h1>فاکتور خرید</h1><p>انتشارات اولوالالباب</p><p>شماره سفارش: ${esc(currentAccountOrderId)} | تاریخ: ${esc(order.date || order.createdAt || "ثبت نشده")}</p><p>مشتری (صاحب حساب): ${esc(order.accountName || order.customerAccount?.name || "ثبت نشده")} | شماره مشتری: ${esc(order.accountPhone || order.customerAccount?.phone || "ثبت نشده")}</p><p>گیرنده: ${esc(customer.name || [customer.firstName, customer.lastName].filter(Boolean).join(" "))} | شماره گیرنده: ${esc(customer.phone || order.shipping?.phone || order.phone || "ثبت نشده")}</p><table><thead><tr><th>ردیف</th><th>محصول</th><th>تعداد</th><th>قیمت واحد</th><th>جمع</th></tr></thead><tbody>${rows}</tbody></table><p>جمع محصولات: ${formatPrice(subtotal)} تومان</p><p>هزینه ارسال: ${formatPrice(shippingCost)} تومان</p><div class="total">مبلغ نهایی: ${formatPrice(total)} تومان</div><p class="muted">وضعیت سفارش: ${esc(order.status || "در انتظار بررسی")}</p><script>window.onload=()=>setTimeout(()=>window.print(),250)<\/script></body></html>`);
    w.document.close();
  }

  document.addEventListener("click", (event) => {
    const detailsButton = event.target.closest("[data-account-order-details]");
    if (detailsButton) showAccountOrderDetails(detailsButton.dataset.accountOrderDetails);
    if (event.target.closest("#backToOrdersBtn")) showAccountView("orders");
    if (event.target.closest("#accountOrderInvoiceBtn")) printAccountOrderInvoice();
  });

  // به‌روزرسانی آمار پیشخوان
  function renderAccountDashboard() {
    const orders = getCurrentUserOrders();

    const ordersCount = document.getElementById("dashboardOrdersCount");

    const completedCount = document.getElementById("dashboardCompletedCount");

    const purchaseTotal = document.getElementById("dashboardPurchaseTotal");

    const favoritesCount = document.getElementById("dashboardFavoritesCount");

    const recentOrders = document.getElementById("dashboardRecentOrders");

    // تعداد کل سفارش‌ها
    if (ordersCount) {
      ordersCount.textContent = orders.length.toLocaleString("fa-IR");
    }

    // تعداد سفارش‌های تکمیل‌شده
    const completedStatuses = ["تکمیل شد", "تکمیل‌شده", "تکمیل شده"];

    const completedOrders = orders.filter((order) => {
      return completedStatuses.includes(String(order.status || "").trim());
    });

    if (completedCount) {
      completedCount.textContent =
        completedOrders.length.toLocaleString("fa-IR");
    }

    // مجموع مبالغ ثبت‌شده سفارش‌ها
    const total = orders.reduce((sum, order) => {
      const amount = Number(
        order.finalTotal ?? order.total ?? order.subtotal ?? 0,
      );

      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);

    if (purchaseTotal) {
      purchaseTotal.textContent = `${formatPrice(total)} تومان`;
    }

    // تعداد علاقه‌مندی‌ها
    const favorites = readAccountStorage("favorites", []);

    if (favoritesCount) {
      const count = Array.isArray(favorites) ? favorites.length : 0;
      favoritesCount.textContent = count.toLocaleString("fa-IR");
    }

    // سه سفارش آخر در پیشخوان
    if (recentOrders) {
      if (!orders.length) {
        recentOrders.innerHTML = `
          <p class="no-result">
            هنوز سفارشی ثبت نکرده‌اید.
          </p>
        `;
      } else {
        recentOrders.innerHTML = orders
          .slice(0, 3)
          .map((order) => createAccountOrderCard(order))
          .join("");
      }
    }
  }

  // =====================================================
  // پروفایل کاربر و داشبورد حساب کاربری
  // =====================================================

  if (profileBtn) {
    profileBtn.addEventListener("click", function () {
      // اگر کاربر از صفحه اختصاصی علوم دینی وارد حساب شود، حالت تک‌صفحه‌ای را ببند.
      document.body.classList.remove("curriculum-page-mode");
      const name = localStorage.getItem("userName");
      const phone = localStorage.getItem("userPhone");

      // اگر کاربر وارد حساب نشده باشد
      if (!name) {
        updateProfileUI();
        return;
      }

      // نمایش اطلاعات کاربر
      if (profileUserName) {
        profileUserName.textContent = name;
      }

      if (profileUserPhone) {
        profileUserPhone.textContent = phone || "-";
      }

      const dashboardUserName = document.getElementById("dashboardUserName");

      if (dashboardUserName) {
        dashboardUserName.textContent = name;
      }

      // بازگشت به پیشخوان داشبورد
      if (typeof showAccountView === "function") {
        showAccountView("dashboard");
      } else if (typeof backToProfile === "function") {
        backToProfile();
      }

      // به‌روزرسانی علاقه‌مندی‌ها
      if (typeof renderFavorites === "function") {
        renderFavorites();
      }

      // به‌روزرسانی آمار داشبورد، در صورت تعریف توابع
      if (typeof renderAccountDashboard === "function") {
        renderAccountDashboard();
      }

      // نمایش ورودی پنل ناشر فقط برای شماره ثبت‌شده در مدیریت ناشرها
      updatePublisherPortalButton();
      // باز کردن پنجره حساب کاربری
      openModal(profileModal);
    });
  }

  // =====================================================
  // ویرایش حساب کاربری
  // =====================================================

  const accountInfoBtn = document.getElementById("accountInfoBtn");
  const editAccountModal = document.getElementById("editAccountModal");
  const editAccountName = document.getElementById("editAccountName");
  const editAccountPhone = document.getElementById("editAccountPhone");
  const saveAccountChangesBtn = document.getElementById(
    "saveAccountChangesBtn",
  );

  // باز کردن فرم ویرایش اطلاعات
  if (accountInfoBtn) {
    accountInfoBtn.addEventListener("click", function () {
      if (editAccountName) {
        editAccountName.value = localStorage.getItem("userName") || "";
      }

      if (editAccountPhone) {
        editAccountPhone.value = localStorage.getItem("userPhone") || "";
      }

      openModal(editAccountModal);
    });
  }

  // ذخیره اطلاعات و به‌روزرسانی داشبورد
  if (saveAccountChangesBtn) {
    saveAccountChangesBtn.addEventListener("click", function () {
      const name = editAccountName ? editAccountName.value.trim() : "";

      const phone = editAccountPhone ? editAccountPhone.value.trim() : "";

      if (!name) {
        showAccountNotice("لطفاً نام و نام خانوادگی خود را وارد کنید.", "error");
        return;
      }

      if (!/^09\d{9}$/.test(phone)) {
        showAccountNotice("شماره موبایل صحیح نیست. نمونه صحیح: 09123456789", "error");
        return;
      }

      // ذخیره اطلاعات حساب؛ اگر شماره حساب تغییر کرد، داده‌های شخصی به کلید جدید منتقل می‌شوند.
      const oldPhone = normalizeAccountPhone(localStorage.getItem("userPhone"));
      const newPhone = normalizeAccountPhone(phone);
      if (oldPhone && oldPhone !== newPhone && readCustomerAccounts()[newPhone]) {
        showAccountNotice("این شماره موبایل قبلاً به حساب دیگری اختصاص داده شده است.", "error");
        return;
      }
      if (oldPhone && oldPhone !== newPhone) {
        migrateAccountPhoneData(oldPhone, newPhone, name);
      }
      localStorage.setItem("userName", name);
      localStorage.setItem("userPhone", newPhone);
      saveCustomerAccount(name, newPhone);
      refreshAccountScopedData();

      // به‌روزرسانی دکمه پروفایل
      updateProfileUI();

      // به‌روزرسانی اطلاعات شخصی
      if (profileUserName) {
        profileUserName.textContent = name;
      }

      if (profileUserPhone) {
        profileUserPhone.textContent = phone;
      }

      // به‌روزرسانی نام در پیشخوان
      const dashboardUserName = document.getElementById("dashboardUserName");

      if (dashboardUserName) {
        dashboardUserName.textContent = name;
      }

      // بستن فرم ویرایش
      closeModal(editAccountModal);

      showAccountNotice("اطلاعات حساب با موفقیت ذخیره شد.");
    });
  }

  // =====================================================
  // سفارش‌های من، خروج از حساب و بستن پروفایل
  // =====================================================

  // نمایش سفارش‌ها در داشبورد جدید
  // رویداد کلیک سفارش‌ها از طریق data-account-view مدیریت می‌شود.
  // بنابراین دیگر نیازی به نمایش سفارش‌ها با alert نیست.

  // خروج از حساب کاربری
  const logoutBtn = document.getElementById("logoutBtn");

  if (logoutBtn) {
    logoutBtn.addEventListener("click", function () {
      showAccountConfirm("آیا مطمئن هستید که می‌خواهید از حساب کاربری خارج شوید؟", function () {
      // پیش از خروج، داده‌های حساب فعلی ذخیره می‌شوند؛ هیچ داده‌ای حذف نمی‌شود.
      try { saveFavorites(); saveCart(); } catch (error) {
        console.warn("ذخیره داده‌های حساب پیش از خروج انجام نشد:", error);
      }
      localStorage.removeItem("userName");
      localStorage.removeItem("userPhone");
      favorites = [];
      cart = [];
      updateFavoritesCount();
      updateCartCount();
      renderFavorites();
      renderCart();

      updateProfileUI();

      if (typeof backToProfile === "function") {
        backToProfile();
      }

      closeModal(profileModal);

      showAccountNotice("با موفقیت از حساب کاربری خارج شدید.");
      }, "بله، خارج می‌شوم");
    });
  }

  // بستن پنجره حساب کاربری
  const closeProfileModal = document.getElementById("closeProfileModal");

  if (closeProfileModal) {
    closeProfileModal.addEventListener("click", function () {
      closeModal(profileModal);
    });
  }

  // =====================================================
  // مدیریت آدرس‌های ذخیره‌شده
  // =====================================================

  const myAddressesBtn = document.getElementById("myAddressesBtn");
  const addressesModal = document.getElementById("addressesModal");
  const addressesList = document.getElementById("addressesList");
  const addressesCount = document.getElementById("addressesCount");

  const addressTitle = document.getElementById("addressTitle");
  const addressFirstName = document.getElementById("addressFirstName");
  const addressLastName = document.getElementById("addressLastName");
  const addressPhone = document.getElementById("addressPhone");
  let addressProvince = document.getElementById("addressProvince");
  let addressCity = document.getElementById("addressCity");
  const addressFull = document.getElementById("addressFull");
  const addressPostalCode = document.getElementById("addressPostalCode");
  const addressDefault = document.getElementById("addressDefault");

  const saveAddressBtn = document.getElementById("saveAddressBtn");
  const cancelAddressEditBtn = document.getElementById("cancelAddressEditBtn");
  const addressFormTitle = document.getElementById("addressFormTitle");

  let addressPlaque = document.getElementById("addressPlaque");
  let addressUnit = document.getElementById("addressUnit");
  let editingAddressId = null;

  // تبدیل ورودی‌های استان و شهر به فهرست انتخابی
  addressProvince = makeSelect(
    addressProvince,
    "addressProvince",
    "انتخاب استان",
  );
  addressCity = makeSelect(addressCity, "addressCity", "انتخاب شهر");

  if (addressProvince) populateProvinceSelect(addressProvince, "");

  if (addressCity) populateCitySelect(addressCity, "", "");

  if (addressProvince && addressCity) {
    addressProvince.addEventListener("change", function () {
      populateCitySelect(addressCity, addressProvince.value, "");
    });
  }

  // افزودن فیلدهای پلاک و واحد به فرم آدرس، در صورت نبودن در HTML
  function ensureAddressExtraField(id, labelText) {
    let input = document.getElementById(id);
    if (input) return input;

    if (!addressFull || !addressFull.parentElement) return null;

    const wrapper = document.createElement("div");
    wrapper.className = addressFull.parentElement.className || "modal-field";
    wrapper.innerHTML = `
      <label for="${id}">${labelText}</label>
      <input type="text" id="${id}" name="${id}">
    `;

    addressFull.parentElement.insertAdjacentElement("afterend", wrapper);
    return wrapper.querySelector("input");
  }

  addressPlaque = ensureAddressExtraField("addressPlaque", "پلاک *");
  addressUnit = ensureAddressExtraField("addressUnit", "واحد (اختیاری)");

  function getUserAddressStorageKey() {
    const phone = String(localStorage.getItem("userPhone") || "").trim();
    return phone ? `userAddresses_${phone}` : "userAddresses_guest";
  }

  function getUserAddresses() {
    const key = getUserAddressStorageKey();
    let addresses = readStorage(key, null);

    // مهاجرت یک‌باره آدرس‌های نسخه قبلی به حساب فعلی؛ داده قبلی حذف نمی‌شود.
    if (!Array.isArray(addresses)) {
      const legacy = readStorage("userAddresses", []);
      const migrationDone = localStorage.getItem("userAddressesMigrationDone") === "true";
      addresses = !migrationDone && Array.isArray(legacy) ? legacy : [];
      if (localStorage.getItem("userPhone")) {
        localStorage.setItem(key, JSON.stringify(addresses));
        if (!migrationDone) localStorage.setItem("userAddressesMigrationDone", "true");
      }
    }
    return addresses;
  }

  function saveUserAddresses(addresses) {
    localStorage.setItem(getUserAddressStorageKey(), JSON.stringify(addresses));
  }

  // آدرسِ اولین سفارش هر حساب فقط یک‌بار به فهرست آدرس‌های همان حساب افزوده می‌شود.
  function saveFirstOrderAddress(order) {
    const phone = normalizeAccountPhone(order?.accountPhone || order?.customerAccount?.phone || "");
    if (!phone) return false;

    const savedFlagKey = `firstOrderAddressSaved_${phone}`;
    if (localStorage.getItem(savedFlagKey) === "true") return false;

    const customer = order.customer && typeof order.customer === "object" ? order.customer : {};
    const shipping = order.shipping && typeof order.shipping === "object" ? order.shipping : {};
    const firstName = String(customer.firstName || "").trim();
    const lastName = String(customer.lastName || "").trim();
    const receiver = [firstName, lastName].filter(Boolean).join(" ");
    const addressText = String(customer.address || shipping.address || "").trim();

    if (!firstName || !lastName || !addressText) return false;

    const addresses = getUserAddresses();
    const newAddress = {
      id: `first-order-${order.id || Date.now()}`,
      title: "آدرس سفارش اول",
      firstName,
      lastName,
      receiver,
      phone: String(customer.phone || order.phone || phone),
      province: String(customer.province || shipping.province || ""),
      city: String(customer.city || shipping.city || ""),
      full: addressText,
      plaque: String(customer.plaque || shipping.plaque || ""),
      unit: String(customer.unit || shipping.unit || ""),
      postalCode: String(customer.postalCode || shipping.postalCode || ""),
      isDefault: addresses.length ? false : true,
      savedFromFirstOrder: true,
    };

    addresses.push(newAddress);
    saveUserAddresses(addresses);
    localStorage.setItem(savedFlagKey, "true");
    renderAddresses();
    updateDashboardAddressesCount();
    return true;
  }

  function updateAddressesCount() {
    if (addressesCount) {
      addressesCount.textContent =
        getUserAddresses().length.toLocaleString("fa-IR");
    }
  }

  function renderAddresses() {
    if (!addressesList) return;

    const addresses = getUserAddresses();

    if (!addresses.length) {
      addressesList.innerHTML = `
        <div class="account-addresses-empty">
          <span aria-hidden="true">📍</span>
          <strong>هنوز آدرسی ثبت نکرده‌اید</strong>
          <p>برای ثبت نشانی محل تحویل سفارش، روی «افزودن آدرس جدید» بزنید.</p>
        </div>`;
      updateAddressesCount();
      return;
    }

    addressesList.innerHTML = addresses
      .map(
        (address) => `
      <article class="account-address-card">
        <div class="account-address-card-top">
          <div class="account-address-title">
            <span class="account-address-pin" aria-hidden="true">📍</span>
            <h3>${escapeHTML(address.title || "آدرس")}</h3>
          </div>
          ${address.isDefault ? '<span class="account-address-default">آدرس پیش‌فرض</span>' : ""}
        </div>
        <div class="account-address-recipient">
          <strong>${escapeHTML(address.receiver || "")}</strong>
          <span>${escapeHTML(address.phone || "")}</span>
        </div>
        <p class="account-address-location">${escapeHTML(address.province || "")}، ${escapeHTML(address.city || "")}</p>
        <p class="account-address-full">${escapeHTML(address.full || "")}</p>
        <div class="account-address-details">
          <span>پلاک: ${escapeHTML(address.plaque || "—")}</span>
          <span>واحد: ${escapeHTML(address.unit || "—")}</span>
          <span>کد پستی: ${escapeHTML(address.postalCode || "—")}</span>
        </div>
        <div class="account-address-actions">
          <button type="button" class="account-address-edit" data-edit-address="${escapeHTML(address.id)}">ویرایش</button>
          ${!address.isDefault ? `<button type="button" class="account-address-make-default" data-default-address="${escapeHTML(address.id)}">تنظیم به‌عنوان پیش‌فرض</button>` : ""}
          <button type="button" class="account-address-delete" data-delete-address="${escapeHTML(address.id)}">حذف</button>
        </div>
      </article>
    `,
      )
      .join("");

    updateAddressesCount();
  }

  function resetAddressForm() {
    editingAddressId = null;

    if (addressTitle) addressTitle.value = "";
    if (addressFirstName) addressFirstName.value = "";
    if (addressLastName) addressLastName.value = "";
    if (addressPhone) addressPhone.value = "";
    if (addressProvince) addressProvince.value = "";
    if (addressCity) populateCitySelect(addressCity, "", "");
    if (addressFull) addressFull.value = "";
    if (addressPostalCode) addressPostalCode.value = "";
    if (addressPlaque) addressPlaque.value = "";
    if (addressUnit) addressUnit.value = "";
    if (addressDefault) addressDefault.checked = false;

    if (addressFormTitle) addressFormTitle.textContent = "افزودن آدرس جدید";
    if (saveAddressBtn) saveAddressBtn.textContent = "ذخیره آدرس";
    if (cancelAddressEditBtn) cancelAddressEditBtn.style.display = "none";
  }

  function openAddressesModal() {
    resetAddressForm();
    openModal(addressesModal);
  }

  if (myAddressesBtn) {
    myAddressesBtn.addEventListener("click", openAddressesModal);
  }

  if (saveAddressBtn) {
    saveAddressBtn.addEventListener("click", function () {
      const title = addressTitle ? addressTitle.value.trim() : "";
      const firstName = addressFirstName ? addressFirstName.value.trim() : "";
      const lastName = addressLastName ? addressLastName.value.trim() : "";
      const receiver = [firstName, lastName].filter(Boolean).join(" ");
      const phone = addressPhone ? addressPhone.value.trim() : "";
      const province = addressProvince ? addressProvince.value : "";
      const city = addressCity ? addressCity.value : "";
      const full = addressFull ? addressFull.value.trim() : "";
      const postalCode = addressPostalCode
        ? addressPostalCode.value.trim()
        : "";
      const plaque = addressPlaque ? addressPlaque.value.trim() : "";
      const unit = addressUnit ? addressUnit.value.trim() : "";

      if (
        !title ||
        !firstName ||
        !lastName ||
        !phone ||
        !province ||
        !city ||
        !full ||
        !plaque ||
        !postalCode
      ) {
        showAccountNotice("لطفاً تمام قسمت‌های ضروری را پر کنید.", "error");
        return;
      }

      if (!/^09\d{9}$/.test(phone)) {
        showAccountNotice("شماره موبایل باید ۱۱ رقم باشد و با 09 شروع شود.", "error");
        return;
      }

      if (!/^\d{10}$/.test(postalCode)) {
        showAccountNotice("کد پستی باید ۱۰ رقم باشد.", "error");
        return;
      }

      let addresses = getUserAddresses();

      const newAddress = {
        id: editingAddressId || Date.now().toString(),
        title,
        firstName,
        lastName,
        receiver,
        phone,
        province,
        city,
        full,
        plaque,
        unit,
        postalCode,
        isDefault: Boolean(addressDefault && addressDefault.checked),
      };

      if (newAddress.isDefault) {
        addresses = addresses.map((address) => ({
          ...address,
          isDefault: false,
        }));
      }

      if (editingAddressId) {
        addresses = addresses.map((address) =>
          String(address.id) === String(editingAddressId)
            ? { ...address, ...newAddress }
            : address,
        );
      } else {
        if (!addresses.length) newAddress.isDefault = true;
        addresses.push(newAddress);
      }

      saveUserAddresses(addresses);
      renderAddresses();
      updateDashboardAddressesCount();
      resetAddressForm();
      closeModal(addressesModal);
      showAccountNotice(editingAddressId ? "تغییرات آدرس با موفقیت ذخیره شد." : "آدرس با موفقیت ثبت شد.");
    });
  }

  if (cancelAddressEditBtn) {
    cancelAddressEditBtn.addEventListener("click", resetAddressForm);
  }

  if (addressesList) {
    addressesList.addEventListener("click", function (event) {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const editButton = target.closest("[data-edit-address]");
      const deleteButton = target.closest("[data-delete-address]");
      const defaultButton = target.closest("[data-default-address]");

      let addresses = getUserAddresses();

      if (editButton) {
        const id = editButton.dataset.editAddress;
        const address = addresses.find(
          (item) => String(item.id) === String(id),
        );
        if (!address) return;

        editingAddressId = address.id;

        if (addressTitle) addressTitle.value = address.title || "";
        const legacyReceiverParts = String(address.receiver || "").trim().split(/\s+/);
        if (addressFirstName) addressFirstName.value = address.firstName || legacyReceiverParts.shift() || "";
        if (addressLastName) addressLastName.value = address.lastName || legacyReceiverParts.join(" ");
        if (addressPhone) addressPhone.value = address.phone || "";

        if (addressProvince) {
          populateProvinceSelect(addressProvince, address.province || "");
        }

        if (addressCity) {
          populateCitySelect(
            addressCity,
            address.province || "",
            address.city || "",
          );
        }

        if (addressFull) addressFull.value = address.full || "";
        if (addressPostalCode)
          addressPostalCode.value = address.postalCode || "";
        if (addressPlaque) addressPlaque.value = address.plaque || "";
        if (addressUnit) addressUnit.value = address.unit || "";
        if (addressDefault) addressDefault.checked = Boolean(address.isDefault);

        if (addressFormTitle) addressFormTitle.textContent = "ویرایش آدرس";
        if (saveAddressBtn) saveAddressBtn.textContent = "ذخیره تغییرات";
        if (cancelAddressEditBtn) cancelAddressEditBtn.style.display = "block";

        // فرم ویرایش داخل پنجرهٔ جداگانه است؛ پس از انتخاب ویرایش باید همان پنجره باز شود.
        openModal(addressesModal);
        if (addressTitle) {
          requestAnimationFrame(() => {
            addressTitle.focus({ preventScroll: true });
          });
        }
      }

      if (deleteButton) {
        const id = deleteButton.dataset.deleteAddress;

        showAccountConfirm("آیا از حذف این آدرس مطمئن هستید؟", function () {
          addresses = getUserAddresses().filter((item) => String(item.id) !== String(id));
          if (addresses.length && !addresses.some((item) => item.isDefault)) {
            addresses[0].isDefault = true;
          }
          saveUserAddresses(addresses);
          renderAddresses();
          updateDashboardAddressesCount();
          showAccountNotice("آدرس با موفقیت حذف شد.");
        });
      }

      if (defaultButton) {
        const id = defaultButton.dataset.defaultAddress;

        addresses = addresses.map((item) => ({
          ...item,
          isDefault: String(item.id) === String(id),
        }));

        saveUserAddresses(addresses);
        renderAddresses();
      }
    });
  }

  // به‌روزرسانی شمارنده آدرس‌ها در داشبورد
  function updateDashboardAddressesCount() {
    const count = getUserAddresses().length;
    const element = document.getElementById("addressesCount");

    if (element) {
      element.textContent = count.toLocaleString("fa-IR");
    }
  }

  updateAddressesCount();
  updateDashboardAddressesCount();

  // پیمایش دسته‌بندی‌ها با دکمه‌های فلش
  const categoryScroller = document.querySelector(".categories .category-grid");
  document.querySelectorAll("[data-category-scroll]").forEach((button) => {
    button.addEventListener("click", function () {
      if (!categoryScroller) return;
      // فلش راست باید به محتوای سمت راست برود؛ فلش چپ برعکس آن است.
      const direction = button.dataset.categoryScroll === "right" ? 1 : -1;
      const card = categoryScroller.querySelector(".category-card");
      const distance = card ? card.getBoundingClientRect().width + 14 : 180;
      categoryScroller.scrollBy({
        left: direction * distance * 2,
        behavior: "smooth",
      });
    });
  });

  // پیمایش محصولات پرفروش؛ جهت فلش‌ها با جهت واقعی حرکت هماهنگ است.
  const specialOffersScroller = document.getElementById("specialOffersGrid");
  document
    .querySelectorAll("[data-special-offers-scroll]")
    .forEach((button) => {
      button.addEventListener("click", () => {
        if (!specialOffersScroller) return;
        const direction =
          button.dataset.specialOffersScroll === "right" ? 1 : -1;
        const card = specialOffersScroller.querySelector(".product-card");
        const amount = card ? card.getBoundingClientRect().width + 16 : 240;
        specialOffersScroller.scrollBy({
          left: direction * amount,
          behavior: "smooth",
        });
      });
    });

  const newProductsScroller = document.getElementById("newProductsGrid");
  document.querySelectorAll("[data-new-products-scroll]").forEach((button) => {
    button.addEventListener("click", function () {
      if (!newProductsScroller) return;
      const direction = button.dataset.newProductsScroll === "right" ? 1 : -1;
      const card = newProductsScroller.querySelector(".product-card");
      const distance = card ? card.getBoundingClientRect().width + 16 : 220;
      newProductsScroller.scrollBy({
        left: direction * distance * 2,
        behavior: "smooth",
      });
    });
  });

  const bestSellersScroller = document.getElementById("bestSellersGrid");
  document.querySelectorAll("[data-best-sellers-scroll]").forEach((button) => {
    button.addEventListener("click", function () {
      if (!bestSellersScroller) return;
      const direction = button.dataset.bestSellersScroll === "right" ? 1 : -1;
      const card = bestSellersScroller.querySelector(".product-card");
      const distance = card ? card.getBoundingClientRect().width + 16 : 220;
      bestSellersScroller.scrollBy({
        left: direction * distance * 2,
        behavior: "smooth",
      });
    });
  });

  // پیمایش ناشران با فلش‌ها؛ بدون نمایش نوار اسکرول
  const publisherScroller = document.getElementById("publishersGrid");
  document.querySelectorAll("[data-publisher-scroll]").forEach((button) => {
    button.addEventListener("click", function () {
      if (!publisherScroller) return;
      const direction = button.dataset.publisherScroll === "right" ? -1 : 1;
      const card = publisherScroller.querySelector(".publisher-card");
      const gap = 14;
      const distance = card ? card.getBoundingClientRect().width + gap : 220;
      publisherScroller.scrollBy({
        left: direction * distance * 2,
        behavior: "smooth",
      });
    });
  });

  // =====================================================
  // دسته‌بندی‌ها
  // =====================================================

  document.querySelectorAll(".category-card").forEach((card) => {
    card.addEventListener("click", function () {
      const category = card.dataset.category || card.innerText.trim();

      const result = getVisibleProducts().filter(
        (product) =>
          String(product.category).includes(category) ||
          String(product.name).includes(category),
      );

      showingAllProducts = true;
      renderProducts(result);

      const title = document.getElementById("productsTitle");
      if (title) title.textContent = category;

      const section = document.getElementById("products");
      if (section) section.scrollIntoView({ behavior: "smooth" });
    });
  });

  function showAllProducts() {
    if (!isAllProductsPage) {
      window.location.href = "all-products.html";
      return;
    }
    if (searchInput) searchInput.value = "";
    searchCategoryFilter = searchPublisherFilter = searchAuthorFilter =
      searchTranslatorFilter = searchYearFilter = searchMinPrice = searchMaxPrice = "";
    searchSortMode = "relevance";
    ["searchCategoryFilter","searchPublisherFilter","searchAuthorFilter","searchTranslatorFilter","searchYearFilter","searchMinPrice","searchMaxPrice"].forEach(id => {
      const control = document.getElementById(id); if (control) control.value = "";
    });
    const sortControl = document.getElementById("searchSortMode");
    if (sortControl) sortControl.value = "relevance";
    showingAllProducts = true;

    // فقط محصولات فعال نمایش داده می‌شوند؛ محصولات غیرفعال در فروشگاه عمومی نیستند.
    renderProducts(getVisibleProducts());
    const resultCount = document.getElementById("advancedSearchCount");
    if (resultCount) resultCount.textContent = `${getVisibleProducts().length.toLocaleString("fa-IR")} محصول پیدا شد`;

    const title = document.getElementById("productsTitle");
    if (title) title.textContent = "همه محصولات فروشگاه";

    const section = document.getElementById("products");
    if (section) section.scrollIntoView({ behavior: "smooth" });
  }

  setupAdvancedSearch();

  const allProductsBtn = document.getElementById("allProductsBtn");
  const allCategoriesBtn = document.getElementById("allCategoriesBtn");
  const clearFilterBtn = document.getElementById("clearFilterBtn");

  if (allProductsBtn) {
    allProductsBtn.addEventListener("click", function () {
      const section = document.getElementById("categories");
      if (section) section.scrollIntoView({ behavior: "smooth" });
      else showAllProducts();
    });
  }

  if (allCategoriesBtn)
    allCategoriesBtn.addEventListener("click", showAllProducts);
  if (clearFilterBtn) clearFilterBtn.addEventListener("click", showAllProducts);

  // =====================================================
  // دکمه خرید
  // =====================================================

  const shopBtn = document.getElementById("shopBtn");

  if (shopBtn) {
    shopBtn.addEventListener("click", function () {
      const section = document.getElementById("products");
      if (section) section.scrollIntoView({ behavior: "smooth" });
    });
  }

  // =====================================================
  // خانه و لوگو
  // =====================================================

  const homeBtn = document.getElementById("homeBtn");

  if (homeBtn) {
    homeBtn.addEventListener("click", function (event) {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  // =====================================================
  // دکمه سبد خرید
  // =====================================================

  if (cartBtn) {
    cartBtn.addEventListener("click", function () {
      renderCart();
      openModal(cartModal);
    });
  }

  // انتقال همه پیوندها و دکمه‌های «همه محصولات» به صفحه مستقل؛
  // در خود صفحه همه محصولات، کلیک فقط فهرست کامل را بازیابی می‌کند.
  document.addEventListener(
    "click",
    function (event) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const allProductsControl = target.closest("a, button");
      if (!allProductsControl || allProductsControl.disabled) return;
      const label = (allProductsControl.textContent || "")
        .replace(/\s+/g, " ")
        .trim();
      if (label !== "همه محصولات" && label !== "همه محصولات فروشگاه") return;
      if (isAllProductsPage) {
        if (allProductsControl.id === "clearFilterBtn") return;
        event.preventDefault();
        if (searchInput) searchInput.value = "";
        renderProducts(getVisibleProducts());
        const title = document.getElementById("productsTitle");
        if (title) title.textContent = "همه محصولات فروشگاه";
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      window.location.href = "all-products.html";
    },
    true,
  );

  // =====================================================
  // رویدادهای کلیک
  // =====================================================

  document.addEventListener("click", function (event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const favoriteButton = target.closest(".favorite-toggle");

    if (favoriteButton) {
      event.preventDefault();
      event.stopPropagation();

      const id = favoriteButton.dataset.id;
      toggleFavorite(id);

      if (productModal && productModal.classList.contains("show")) {
        showProduct(id);
      }

      return;
    }

    const addButton = target.closest(".add-cart");
    if (addButton) {
      addToCart(addButton.dataset.id);
      return;
    }

    const viewButton = target.closest(".view-product");
    if (viewButton) {
      showProduct(viewButton.dataset.id);
      return;
    }

    // کلیک روی تصویر کارت محصول نیز پنجره مشاهده همان محصول را باز می‌کند.
    // دکمه علاقه‌مندی از این رفتار مستثناست و رویداد خودش را دارد.
    const productImage = target.closest(".product-image");
    if (productImage && !target.closest(".favorite-toggle")) {
      const productCard = productImage.closest(".product-card");
      const productId = productCard?.dataset.id;
      if (productId) {
        showProduct(productId);
        return;
      }
    }

    const productLinkButton = target.closest(".get-product-link");

    if (productLinkButton) {
      showProductLink(productLinkButton.dataset.id);
      return;
    }

    if (target.closest("#copyProductLinkBtn")) {
      const input = document.getElementById("productLinkInput");
      const feedback = document.getElementById("productLinkFeedback");

      if (!input) return;

      const showFeedback = (message, state = "success") => {
        if (!feedback) return;
        feedback.textContent = message;
        feedback.className = `product-link-feedback is-${state}`;
        feedback.hidden = false;
      };

      const copyWithFallback = () => {
        input.focus();
        input.select();
        input.setSelectionRange(0, input.value.length);

        try {
          const copied = document.execCommand("copy");
          if (copied) {
            showFeedback("لینک با موفقیت کپی شد", "success");
          } else {
            showFeedback("کپی خودکار انجام نشد؛ لینک را انتخاب و کپی کنید", "warning");
          }
        } catch {
          showFeedback("کپی خودکار انجام نشد؛ لینک را انتخاب و کپی کنید", "warning");
        }
      };

      const link = input.value;

      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard
          .writeText(link)
          .then(() => showFeedback("لینک با موفقیت کپی شد", "success"))
          .catch(copyWithFallback);
      } else {
        copyWithFallback();
      }

      return;
    }

    const removeButton = target.closest(".remove-cart");
    if (removeButton) {
      removeFromCart(removeButton.dataset.id);
      return;
    }

    const quantityButton = target.closest(".quantity-btn");

    if (quantityButton) {
      const id = quantityButton.dataset.id;

      if (quantityButton.dataset.action === "increase") increaseQuantity(id);
      else if (quantityButton.dataset.action === "decrease")
        decreaseQuantity(id);

      return;
    }

    const detailButton = target.closest("#detailAddCart");

    if (detailButton) {
      const quantityText =
        productModal?.querySelector("#detailQuantity")?.textContent || "1";
      const normalizedQuantity = String(quantityText)
        .replace(/[۰-۹]/g, (digit) =>
          String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)),
        )
        .replace(/[٠-٩]/g, (digit) =>
          String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)),
        );
      const selectedQuantity = Math.max(
        1,
        Math.floor(Number(normalizedQuantity) || 1),
      );

      addToCart(detailButton.dataset.id, selectedQuantity);
      closeModal(productModal);
      return;
    }

    const allProductsButton = target.closest("[data-go-all-products]");
    if (allProductsButton) {
      window.location.href = "all-products.html";
      return;
    }

    const closeButton = target.closest("[data-close]");

    if (closeButton) {
      closeModal(document.getElementById(closeButton.dataset.close));
      return;
    }

    if (target.classList.contains("modal")) {
      closeModal(target);
    }
  });

  // =====================================================
  // کلید Escape
  // =====================================================

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;

    document.querySelectorAll(".modal.show").forEach(closeModal);
  });

  // =====================================================
  // اسکرول هدر
  // =====================================================

  const header = document.querySelector(".header");
  let headerIsScrolled = false;

  function updateHeaderOnScroll() {
    if (!header) return;

    // فاصلهٔ آستانه‌ها مانع رفت‌وبرگشت سریع کلاس هنگام تغییر ارتفاع هدر می‌شود.
    const currentScroll = window.scrollY || document.documentElement.scrollTop || 0;

    if (!headerIsScrolled && currentScroll > 60) {
      headerIsScrolled = true;
      header.classList.add("scrolled");
    } else if (headerIsScrolled && currentScroll < 15) {
      headerIsScrolled = false;
      header.classList.remove("scrolled");
    }
  }

  let headerScrollUpdatePending = false;
  window.addEventListener("scroll", () => {
    if (headerScrollUpdatePending) return;
    headerScrollUpdatePending = true;
    window.requestAnimationFrame(() => {
      updateHeaderOnScroll();
      headerScrollUpdatePending = false;
    });
  }, { passive: true });
  updateHeaderOnScroll();
  // بازکردن مستقیم محصول از طریق لینک اختصاصی
  const requestedProductId = new URLSearchParams(window.location.search).get(
    "product",
  );

  if (requestedProductId) {
    const requestedProduct = products.find(
      (item) => String(item.id) === requestedProductId,
    );

    if (requestedProduct) {
      showProduct(requestedProductId);
    }
  }
  // =====================================================
  // اتصال فوتر سایت به تنظیمات پنل مدیریت
  // =====================================================

  function applyFooterSettings() {
    let settings = {};

    try {
      settings = JSON.parse(localStorage.getItem("storeSettings") || "{}");
    } catch (error) {
      console.error("خطا در خواندن تنظیمات فوتر:", error);
      return;
    }

    const footer = document.querySelector(".site-footer");

    if (!footer) return;

    // فعال یا غیرفعال‌کردن فوتر
    footer.hidden = settings.footerEnabled === false;

    if (footer.hidden) return;

    // عنوان و توضیحات انتشارات
    const footerTitle = document.getElementById("footerTitle");
    const footerDescription = document.getElementById("footerDescription");

    if (footerTitle && settings.footerAboutTitle !== undefined) {
      footerTitle.textContent = settings.footerAboutTitle;
    } else if (footerTitle && settings.footerTitle !== undefined) {
      footerTitle.textContent = settings.footerTitle;
    }

    if (footerDescription && settings.footerAboutText !== undefined) {
      footerDescription.textContent = settings.footerAboutText;
    } else if (footerDescription && settings.footerDescription !== undefined) {
      footerDescription.textContent = settings.footerDescription;
    }

    // عنوان بخش‌های فوتر
    const contactTitle = footer.querySelector(".footer-contact h3");
    const socialTitle = footer.querySelector(".footer-social h3");
    const servicesTitle = footer.querySelector(".footer-services h3");

    if (contactTitle && settings.footerContactTitle !== undefined) {
      contactTitle.textContent = settings.footerContactTitle;
    }

    if (socialTitle && settings.footerShowSocial === false) {
      socialTitle.parentElement.hidden = true;
    } else if (socialTitle) {
      socialTitle.parentElement.hidden = false;
    }

    if (servicesTitle && settings.footerLinksTitle !== undefined) {
      servicesTitle.textContent = settings.footerLinksTitle;
    }

    // اطلاعات تماس
    const phoneLink = document.getElementById("footerPhone");
    const emailLink = document.getElementById("footerEmail");
    const addressLink = document.getElementById("footerAddress");

    if (phoneLink && settings.footerPhone !== undefined) {
      const phone = String(settings.footerPhone).trim();
      const phoneText = phoneLink.querySelector("span");

      if (phoneText) phoneText.textContent = phone || "شماره تماس";
      phoneLink.href = phone ? "tel:" + phone.replace(/\s+/g, "") : "#";
    }

    if (emailLink && settings.footerEmail !== undefined) {
      const email = String(settings.footerEmail).trim();
      const emailText = emailLink.querySelector("span");

      if (emailText) emailText.textContent = email || "ایمیل";
      emailLink.href = email ? "mailto:" + email : "#";
    }

    if (addressLink && settings.footerAddress !== undefined) {
      const address = String(settings.footerAddress).trim();
      const addressText = addressLink.querySelector("span");

      if (addressText) addressText.textContent = address || "آدرس";
      addressLink.title = address;
      // کلیک روی آدرس باید پنجره انتخاب نشان، گوگل‌مپ و بلد را باز کند.
      addressLink.href = address ? "#footerMapChooser" : "#";
      addressLink.removeAttribute("target");
      addressLink.removeAttribute("rel");
    }

    // نمایش یا مخفی‌کردن بخش‌های فوتر
    const brandSection = footer.querySelector(".footer-brand");
    const contactSection = footer.querySelector(".footer-contact");
    const socialSection = footer.querySelector(".footer-social");
    const linksSection = footer.querySelector(".footer-services");

    if (brandSection && settings.footerShowAbout !== undefined) {
      brandSection.hidden = settings.footerShowAbout === false;
    }

    if (contactSection && settings.footerShowContact !== undefined) {
      contactSection.hidden = settings.footerShowContact === false;
    }

    if (socialSection && settings.footerShowSocial !== undefined) {
      socialSection.hidden = settings.footerShowSocial === false;
    }

    if (linksSection && settings.footerShowLinks !== undefined) {
      linksSection.hidden = settings.footerShowLinks === false;
    }

    // لینک‌های شبکه‌های اجتماعی
    const socialLinks = [
      ["footerWhatsapp", "footerWhatsapp"],
      ["footerBale", "footerBale"],
      ["footerRubika", "footerRubika"],
      ["footerInstagram", "footerInstagram"],
      ["footerTelegram", "footerTelegram"],
    ];

    socialLinks.forEach(function ([elementId, settingKey]) {
      const link = document.getElementById(elementId);
      if (link && settings[settingKey] !== undefined) {
        link.href = settings[settingKey] || "#";
        link.hidden = !settings[settingKey];
      }
    });

    // متن کپی‌رایت
    const copyright = footer.querySelector(".footer-bottom p");

    if (copyright && settings.footerCopyright !== undefined) {
      copyright.textContent = settings.footerCopyright;
    }

    // رنگ‌های فوتر
    if (settings.footerBackground) {
      footer.style.backgroundColor = settings.footerBackground;
    }

    if (settings.footerTextColor) {
      footer.style.color = settings.footerTextColor;
    }

    if (settings.footerLinkColor) {
      footer.querySelectorAll("a").forEach(function (link) {
        link.style.color = settings.footerLinkColor;
      });
    }
  }

  // اجرای تنظیمات هنگام بارگذاری سایت
  applyFooterSettings();

  // همگام‌سازی با پنل مدیریت در تب دیگر؛ بدون دست‌کاری ظاهر پایه سایت
  window.addEventListener("storage", function (event) {
    if (event.key === "storeSettings") {
      applyStoreSettings();
      applyFooterSettings();
    }
    if (
      ["adminProducts", "adminProductsManaged", "productInventory"].includes(
        event.key,
      )
    ) {
      const managed = localStorage.getItem("adminProductsManaged") === "true";
      const savedProducts = readStorage("adminProducts", []);
      if (managed && Array.isArray(savedProducts)) {
        products.splice(
          0,
          products.length,
          ...savedProducts.map(normalizeAdminProduct),
        );
      } else if (Array.isArray(savedProducts)) {
        savedProducts.forEach((p) => {
          const normalized = normalizeAdminProduct(p);
          const index = products.findIndex(
            (item) => String(item.id) === String(normalized.id),
          );
          if (index >= 0)
            products[index] = { ...products[index], ...normalized };
          else products.push(normalized);
        });
      }
      cart = cart.map((item) => {
        const latest = products.find(
          (product) => String(product.id) === String(item.id),
        );
        return latest
          ? {
              ...item,
              name: latest.name,
              price: latest.price,
              image: latest.image,
              icon: latest.icon,
            }
          : item;
      });
      saveCart();
      renderCart();
      renderProducts(
        showingAllProducts ? getVisibleProducts() : getHomeProducts(),
      );
      renderFeaturedSections();
    }
    if (event.key === "storeCategories") renderStoreCategories();
    if (event.key === "storeBanners") renderStoreBanner();
    if (event.key === "storePages") applyStorePages();
    if (event.key === "orders") {
      if (typeof renderAccountOrders === "function") renderAccountOrders();
    }
    if (
      event.key === "productReviews" &&
      typeof renderProductReviews === "function"
    ) {
      renderProductReviews();
    }
  });

  function renderStoreCategories() {
    const grid = document.querySelector(".category-grid");
    const saved = readStorage("storeCategories", null);
    if (!grid || !Array.isArray(saved) || !saved.length) return;
    const icons = {
      کتاب: "📚",
      قرآن: "📖",
      "قلم هوشمند قرآنی": "🖊️",
      "محصولات قرآنی": "🕌",
      "محصولات فرهنگی": "🎁",
      صلوات‌شمار: "📿",
      تسبیح: "📿",
      "مسواک سنتی": "🪥",
    };
    grid.innerHTML = saved
      .map((category) => {
        const safe = escapeHTML(category);
        return `<button class="category-card" data-category="${safe}" type="button"><div aria-hidden="true">${icons[category] || "📦"}</div><strong>${safe}</strong><span>مشاهده محصولات</span></button>`;
      })
      .join("");
    grid.querySelectorAll("[data-category]").forEach((button) =>
      button.addEventListener("click", () => {
        const category = button.dataset.category;
        const matching = getVisibleProducts().filter(
          (product) => product.category === category,
        );
        showingAllProducts = true;
        renderProducts(matching);
        const title = document.getElementById("productsTitle");
        if (title) title.textContent = category;
        document
          .getElementById("products")
          ?.scrollIntoView({ behavior: "smooth" });
      }),
    );
  }

  let defaultHeroBoxMarkup = null;
  let storeBannerTimer = null;
  let storeBannerIndex = 0;
  function renderStoreBanner() {
    const allBanners = readStorage("storeBanners", []);
    const active = Array.isArray(allBanners)
      ? allBanners.filter((banner) => banner && banner.active && banner.image)
      : [];
    const box = document.querySelector(".hero-box");
    if (!box) return;

    if (defaultHeroBoxMarkup === null) defaultHeroBoxMarkup = box.innerHTML;
    if (storeBannerTimer) {
      clearInterval(storeBannerTimer);
      storeBannerTimer = null;
    }

    if (!active.length) {
      if (box.dataset.adminBannerApplied === "true") {
        box.innerHTML = defaultHeroBoxMarkup;
        delete box.dataset.adminBannerApplied;
      }
      return;
    }

    storeBannerIndex = ((storeBannerIndex % active.length) + active.length) % active.length;
    box.dataset.adminBannerApplied = "true";
    box.style.position = "relative";
    box.style.overflow = "hidden";
    const bannerWidth = box.getBoundingClientRect().width || 600;
    box.style.setProperty("--store-banner-width", `${bannerWidth}px`);

    const makeBannerSlide = (banner) => {
      const title = escapeHTML(banner.title || "");
      const text = escapeHTML(banner.text || "");
      const image = `<img src="${escapeHTML(banner.image)}" alt="${title}" loading="eager" decoding="async">`;
      const content = `<div class="store-banner-caption">${title ? `<h2>${title}</h2>` : ""}${text ? `<p>${text}</p>` : ""}${banner.link ? `<span class="hero-btn">مشاهده</span>` : ""}</div>`;
      return banner.link
        ? `<a class="store-banner-slide" href="${escapeHTML(banner.link)}" target="_blank" rel="noopener noreferrer" aria-label="مشاهده ${title}">${image}${content}</a>`
        : `<div class="store-banner-slide">${image}${content}</div>`;
    };

    const draw = () => {
      const slides = active.map(makeBannerSlide).join("");
      const controls = active.length > 1
        ? `<button type="button" data-banner-prev aria-label="بنر قبلی" class="store-banner-arrow store-banner-prev">‹</button><button type="button" data-banner-next aria-label="بنر بعدی" class="store-banner-arrow store-banner-next">›</button><div class="store-banner-dots">${active.map((_, i) => `<button type="button" data-banner-dot="${i}" aria-label="بنر ${i + 1}" class="${i === storeBannerIndex ? "is-active" : ""}"></button>`).join("")}</div>`
        : "";
      box.innerHTML = `<div class="store-banner-track">${slides}</div>${controls}`;
      const track = box.querySelector(".store-banner-track");

      const updateDots = () => {
        box.querySelectorAll("[data-banner-dot]").forEach((dot) => {
          dot.classList.toggle("is-active", Number(dot.dataset.bannerDot) === storeBannerIndex);
        });
      };

      const moveNext = () => {
        if (track.dataset.moving === "true") return;
        track.dataset.moving = "true";
        track.style.transition = "transform 1400ms cubic-bezier(0.22, 0.61, 0.36, 1)";
        track.style.transform = `translateX(${bannerWidth}px)`;
        track.addEventListener("transitionend", () => {
          track.appendChild(track.firstElementChild);
          track.style.transition = "none";
          track.style.transform = "translateX(0)";
          void track.offsetWidth;
          track.style.transition = "";
          track.dataset.moving = "false";
          storeBannerIndex = (storeBannerIndex + 1) % active.length;
          updateDots();
        }, { once: true });
      };

      const movePrevious = () => {
        if (track.dataset.moving === "true") return;
        track.dataset.moving = "true";
        track.style.transition = "none";
        track.insertBefore(track.lastElementChild, track.firstElementChild);
        track.style.transform = `translateX(-${bannerWidth}px)`;
        void track.offsetWidth;
        track.style.transition = "transform 1400ms cubic-bezier(0.22, 0.61, 0.36, 1)";
        track.style.transform = "translateX(0)";
        track.addEventListener("transitionend", () => {
          track.style.transition = "";
          track.dataset.moving = "false";
          storeBannerIndex = (storeBannerIndex - 1 + active.length) % active.length;
          updateDots();
        }, { once: true });
      };

      box.querySelector("[data-banner-next]")?.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        moveNext();
      });
      box.querySelector("[data-banner-prev]")?.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        movePrevious();
      });
      box.querySelectorAll("[data-banner-dot]").forEach((dot) => {
        dot.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          const target = Number(dot.dataset.bannerDot);
          const difference = (target - storeBannerIndex + active.length) % active.length;
          if (difference === 0) return;
          if (difference <= active.length / 2) {
            for (let i = 0; i < difference; i++) {
              setTimeout(moveNext, i * 1460);
            }
          } else {
            for (let i = 0; i < active.length - difference; i++) {
              setTimeout(movePrevious, i * 1460);
            }
          }
        });
      });
    };

    draw();
    if (active.length > 1) {
      storeBannerTimer = setInterval(() => {
        const track = box.querySelector(".store-banner-track");
        if (track && track.dataset.moving !== "true") {
          const next = box.querySelector("[data-banner-next]");
          if (next) next.click();
          else {
            track.style.transition = "transform 1400ms cubic-bezier(0.22, 0.61, 0.36, 1)";
            track.style.transform = `translateX(${bannerWidth}px)`;
          }
        }
      }, 6400);
    }
  }

  const STORE_FAQ_GROUPS = [
    {
      title: "خرید و ثبت سفارش",
      icon: "🛍️",
      items: [
        ["چطور از فروشگاه خرید کنم؟", "محصول موردنظر را انتخاب کنید، آن را به سبد خرید اضافه کنید و پس از بررسی سبد، ادامه ثبت سفارش را بزنید. سپس اطلاعات گیرنده و نشانی را وارد کرده و روش ارسال را انتخاب کنید."],
        ["آیا برای خرید باید حساب کاربری داشته باشم؟", "برای استفاده از بخش‌های حساب کاربری مانند مشاهده سفارش‌ها و ثبت دیدگاه، وارد حساب شوید. اگر هنگام خرید سامانه از شما ورود بخواهد، مراحل نمایش‌داده‌شده را دنبال کنید."],
        ["چطور سفارش خود را نهایی کنم؟", "پس از وارد کردن نام، شماره موبایل، نشانی، کد پستی و روش ارسال، اطلاعات و مبلغ نهایی را بررسی کنید و دکمه تأیید و ثبت سفارش را بزنید."],
        ["آیا پس از ثبت سفارش امکان ویرایش اطلاعات وجود دارد؟", "اگر لازم است اطلاعات گیرنده یا نشانی را اصلاح کنید، در اسرع وقت از بخش پشتیبانی پیام دهید و شماره سفارش را اعلام کنید."],
        ["آیا می‌توانم چند محصول را در یک سفارش بخرم؟", "بله؛ محصولات موردنظر را به سبد خرید اضافه کنید و سپس سفارش را برای همه آن‌ها ثبت کنید."],
      ],
    },
    {
      title: "محصولات و مشخصات کتاب‌ها",
      icon: "📚",
      items: [
        ["مشخصات کامل هر کتاب را از کجا ببینم؟", "صفحه جزئیات محصول را باز کنید. اطلاعاتی مانند نویسنده، مترجم، ناشر، شابک، سال چاپ، قطع، اندازه، نوع جلد و تعداد صفحات، در صورت ثبت‌شدن برای محصول نمایش داده می‌شود."],
        ["آیا محصولات فقط کتاب هستند؟", "خیر؛ فروشگاه می‌تواند کتاب، قرآن، قلم هوشمند قرآنی و دیگر محصولات فرهنگی و قرآنی را عرضه کند."],
        ["چرا بعضی مشخصات یک محصول نمایش داده نمی‌شود؟", "ممکن است آن مشخصه برای این محصول ثبت نشده باشد. برای دریافت اطلاعات بیشتر، نام محصول را برای پشتیبانی ارسال کنید."],
        ["از کجا بفهمم محصول موجود است؟", "وضعیت موجودی در صفحه محصول یا هنگام ثبت سفارش مشخص می‌شود. اگر امکان افزودن کالا به سبد وجود نداشت، برای بررسی موجودی با پشتیبانی تماس بگیرید."],
      ],
    },
    {
      title: "سبد خرید و قیمت‌ها",
      icon: "🧺",
      items: [
        ["چطور تعداد یک محصول را تغییر بدهم؟", "در سبد خرید، تعداد محصول را با کنترل‌های مربوط به همان کالا تغییر دهید و مبلغ به‌روزشده را بررسی کنید."],
        ["چطور محصولی را از سبد خرید حذف کنم؟", "از گزینه حذف کنار همان محصول در سبد خرید استفاده کنید."],
        ["قیمت نهایی سفارش چگونه محاسبه می‌شود؟", "مبلغ کالاها به‌علاوه هزینه روش ارسال انتخابی، مبلغ نهایی سفارش را تشکیل می‌دهد. مبلغ نهایی پیش از تأیید سفارش نمایش داده می‌شود."],
        ["آیا قیمت‌ها ممکن است تغییر کنند؟", "قیمت نمایش‌داده‌شده در فروشگاه ملاک بررسی سفارش است. پیش از ثبت نهایی، مبلغ کالاها و هزینه ارسال را دوباره بررسی کنید."],
      ],
    },
    {
      title: "پرداخت و هزینه‌ها",
      icon: "💳",
      items: [
        ["آیا در نسخه فعلی پرداخت اینترنتی انجام می‌شود؟", "خیر. در نسخه فعلی سایت، پرداخت اینترنتی انجام نمی‌شود و سفارش در همین نسخه به‌صورت محلی در مرورگر ثبت می‌شود."],
        ["هزینه ارسال را چه زمانی می‌بینم؟", "هزینه ارسال پس از انتخاب روش ارسال و در مرحله تأیید نهایی سفارش نمایش داده می‌شود."],
        ["اگر درباره مبلغ سفارش یا پرداخت سؤال داشته باشم چه کنم؟", "پیش از تأیید سفارش، مبلغ کالاها و هزینه ارسال را بررسی کنید. برای ابهام یا مغایرت، شماره سفارش و شرح موضوع را برای پشتیبانی بفرستید."],
      ],
    },
    {
      title: "روش‌های ارسال و پیگیری سفارش",
      icon: "🚚",
      items: [
        ["چه روش‌هایی برای ارسال وجود دارد؟", "روش‌های قابل انتخاب در فرم سفارش شامل پست پیشتاز، پستکس (پست کتاب) و تاپین است. ممکن است بعضی روش‌ها موقتاً در دسترس نباشند."],
        ["چطور روش ارسال را انتخاب کنم؟", "در فرم مشخصات سفارش، یکی از روش‌های فعال را انتخاب کنید. هزینه و توضیحات روش انتخابی در مرحله نهایی نمایش داده می‌شود."],
        ["چطور سفارش ثبت‌شده را پیگیری کنم؟", "وارد حساب کاربری شوید و از بخش سفارش‌های من، وضعیت و جزئیات سفارش را ببینید. برای پیگیری بیشتر می‌توانید با پشتیبانی گفت‌وگو کنید."],
        ["وضعیت‌های سفارش چه معنی دارند؟", "«در انتظار پرداخت» یعنی سفارش هنوز در وضعیت پرداخت قرار دارد؛ «در انتظار بررسی» یعنی سفارش در صف بررسی است؛ «در حال پردازش» یعنی سفارش در حال آماده‌سازی است؛ «ارسال شد» یعنی وضعیت سفارش به ارسال تغییر کرده؛ و «تکمیل شد» یعنی سفارش تکمیل‌شده ثبت شده است."],
        ["اگر سفارش دیر رسید چه کار کنم؟", "از بخش پشتیبانی پیام دهید و شماره سفارش و روش ارسال را اعلام کنید تا وضعیت بررسی شود."],
      ],
    },
    {
      title: "حساب کاربری و اطلاعات مشتری",
      icon: "👤",
      items: [
        ["چطور وارد حساب کاربری شوم؟", "از دکمه ورود یا حساب کاربری در سایت استفاده کنید و مراحل ورود نمایش‌داده‌شده را انجام دهید."],
        ["چطور نام یا شماره موبایل حسابم را اصلاح کنم؟", "از بخش اطلاعات شخصی در حساب کاربری، گزینه ویرایش اطلاعات را انتخاب کنید و اطلاعات را ذخیره کنید."],
        ["چطور از حساب خارج شوم؟", "در بخش حساب کاربری، گزینه خروج از حساب را انتخاب کنید."],
        ["آیا می‌توانم آدرس‌های خود را ذخیره کنم؟", "از بخش نشانی‌ها یا آدرس‌های حساب کاربری، نشانی موردنظر را ثبت و مدیریت کنید؛ در زمان سفارش نیز نشانی گیرنده را با دقت بررسی کنید."],
      ],
    },
    {
      title: "فاکتور و جزئیات سفارش",
      icon: "🧾",
      items: [
        ["فاکتور سفارش را از کجا دریافت کنم؟", "در حساب کاربری به بخش سفارش‌های من بروید، جزئیات سفارش را باز کنید و گزینه چاپ یا دریافت فاکتور را انتخاب کنید."],
        ["در جزئیات سفارش چه اطلاعاتی نمایش داده می‌شود؟", "اطلاعات ثبت‌شده سفارش، کالاها، مبلغ، روش ارسال و اطلاعات مربوط به گیرنده، در صورت ثبت‌شدن، قابل مشاهده است."],
        ["شماره سفارش را از کجا پیدا کنم؟", "شماره سفارش در فهرست سفارش‌های حساب کاربری و صفحه جزئیات همان سفارش نمایش داده می‌شود."],
      ],
    },
    {
      title: "لغو سفارش و مرجوعی کالا",
      icon: "↩️",
      items: [
        ["آیا امکان مرجوع کردن کالا وجود دارد؟", "برای کالاهای غیرالکتریکی، به‌جز قلم هوشمند قرآنی، می‌توانید درخواست مرجوعی ثبت کنید. برای هماهنگی، پیش از ارسال کالا با پشتیبانی تماس بگیرید."],
        ["کدام کالاها قابل مرجوعی نیستند؟", "قلم هوشمند قرآنی و تمام کالاهای الکتریکی و الکترونیکی قابل مرجوعی نیستند؛ حتی اگر در دسته محصولات فرهنگی یا قرآنی قرار گرفته باشند."],
        ["برای درخواست مرجوعی چه کار کنم؟", "از بخش پشتیبانی پیام دهید، شماره سفارش، نام کالا و دلیل درخواست را بنویسید و پیش از ارسال کالا منتظر راهنمایی پشتیبانی بمانید."],
        ["آیا می‌توانم سفارش را لغو کنم؟", "برای درخواست لغو، از طریق پشتیبانی پیام دهید و شماره سفارش را اعلام کنید تا درخواست شما بررسی شود."],
        ["اگر کالای اشتباه یا آسیب‌دیده دریافت کردم چه کنم؟", "پیش از هر اقدامی با پشتیبانی تماس بگیرید و شماره سفارش و توضیح مشکل را ارسال کنید تا موضوع بررسی و راهنمایی شوید."],
      ],
    },
    {
      title: "دیدگاه‌ها و علاقه‌مندی‌ها",
      icon: "⭐",
      items: [
        ["چطور درباره یک محصول نظر ثبت کنم؟", "وارد حساب کاربری شوید، صفحه جزئیات محصول را باز کنید، امتیاز ستاره‌ای را انتخاب کنید و متن دیدگاه را ثبت کنید."],
        ["چرا دیدگاه من بلافاصله نمایش داده نمی‌شود؟", "دیدگاه‌ها پس از بررسی و تأیید، در صفحه محصول نمایش داده می‌شوند."],
        ["آیا می‌توانم دیدگاه خودم را ویرایش یا حذف کنم؟", "در بخش مربوط به دیدگاه‌های حساب کاربری، دیدگاه‌های خود را بررسی کنید. اگر گزینه ویرایش یا حذف در دسترس نبود، از پشتیبانی کمک بگیرید."],
        ["چطور محصولی را به علاقه‌مندی‌ها اضافه کنم؟", "روی علامت قلب محصول بزنید. برای دیدن محصولات ذخیره‌شده، بخش علاقه‌مندی‌ها را در حساب کاربری باز کنید."],
      ],
    },
    {
      title: "باشگاه مشتریان و هدایا",
      icon: "🎁",
      items: [
        ["باشگاه مشتریان چیست؟", "باشگاه مشتریان برای ثبت امتیاز خرید، مشاهده موجودی امتیازها و درخواست هدیه‌های تعریف‌شده فروشگاه است."],
        ["امتیاز خرید چه زمانی اضافه می‌شود؟", "طبق تنظیمات فعلی باشگاه، پس از ثبت موفق سفارش امتیاز محاسبه و فقط یک‌بار برای همان سفارش ثبت می‌شود."],
        ["امتیاز خرید چگونه محاسبه می‌شود؟", "مبلغ مبنا و تعداد امتیاز به‌ازای آن در تنظیمات باشگاه مشتریان تعیین می‌شود. جزئیات و قوانین جاری را در بخش باشگاه مشتریان حساب خود ببینید."],
        ["چطور هدیه دریافت کنم؟", "در بخش باشگاه مشتریان، هدیه‌های قابل دریافت و امتیاز لازم را مشاهده کنید و از همان قسمت درخواست هدیه ثبت کنید."],
        ["تاریخچه امتیازها را از کجا ببینم؟", "در حساب کاربری، بخش باشگاه مشتریان، قسمت تاریخچه امتیازها را باز کنید."],
      ],
    },
    {
      title: "پشتیبانی و گفت‌وگو",
      icon: "🎧",
      items: [
        ["چطور با پشتیبانی ارتباط بگیرم؟", "از دکمه گفت‌وگوی پشتیبانی شناور در سایت استفاده کنید و پیام خود را بنویسید."],
        ["برای پیگیری سفارش چه اطلاعاتی بفرستم؟", "شماره سفارش، شماره تماس ثبت‌شده و توضیح روشن درخواست خود را ارسال کنید. اطلاعات حساس مانند رمز عبور را در پیام ننویسید."],
        ["آیا می‌توانم عکس یا فایل برای پشتیبانی بفرستم؟", "در گفت‌وگوی پشتیبانی، در صورت فعال بودن گزینه پیوست، می‌توانید عکس یا فایل مجاز را همراه پیام ارسال کنید."],
        ["آیا سابقه گفت‌وگوها قابل مشاهده است؟", "پیام‌ها و پاسخ‌های پشتیبانی از بخش گفت‌وگو قابل مشاهده‌اند. در نسخه فعلی آزمایشی، پیام‌ها در همان مرورگر ذخیره می‌شوند."],
      ],
    },
    {
      title: "ناشران و خرید عمده",
      icon: "🏢",
      items: [
        ["چطور ناشر یک کتاب را پیدا کنم؟", "نام ناشر در مشخصات محصول نمایش داده می‌شود، اگر این اطلاعات برای آن محصول ثبت شده باشد."],
        ["آیا سفارش کتاب‌های ناشران مختلف جداگانه بررسی می‌شود؟", "محصولات به ناشر ثبت‌شده در مشخصات هر محصول مرتبط می‌شوند. اگر درباره ناشر یا وضعیت سفارش پرسشی دارید، شماره سفارش و نام کتاب را برای پشتیبانی بفرستید."],
        ["چطور برای خرید عمده اقدام کنم؟", "از پیوند فروش عمده در پایین سایت استفاده کنید. شماره تماس و راه‌های ارتباطی نمایش‌داده‌شده را برای هماهنگی سفارش تعداد بالا به کار ببرید."],
        ["چطور با انتشارات تماس بگیرم؟", "اطلاعات تماس و پیوندهای پیام‌رسان در بخش تماس با ما یا فروش عمده نمایش داده می‌شوند."],
      ],
    },
  ];

  function renderStoreFaq(container, introText) {
    if (!container) return;

    const faq = document.createElement("section");
    faq.className = "store-faq-page";
    faq.setAttribute("aria-label", "سؤالات متداول کتاب رحمانی");

    const heading = document.createElement("div");
    heading.className = "store-faq-heading";
    const title = document.createElement("h2");
    title.textContent = "سؤالات متداول";
    const intro = document.createElement("p");
    intro.className = "store-faq-intro";
    intro.textContent = introText && introText !== "پاسخ پرسش‌های پرتکرار را اینجا وارد کنید." && introText !== "هنوز توضیحی برای این بخش ثبت نشده است."
      ? introText
      : "پاسخ پرسش‌های شما درباره خرید و سفارش از کتاب رحمانی";
    heading.append(title, intro);

    const searchWrap = document.createElement("label");
    searchWrap.className = "store-faq-search";
    searchWrap.setAttribute("aria-label", "جستجو در سؤالات متداول");
    const searchIcon = document.createElement("span");
    searchIcon.className = "store-faq-search-icon";
    searchIcon.setAttribute("aria-hidden", "true");
    searchIcon.textContent = "⌕";
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "جستجو در سؤالات متداول...";
    search.autocomplete = "off";
    searchWrap.append(searchIcon, search);

    // همه دسته‌بندی‌های قبلی حفظ شده‌اند و هرکدام فیلتر مستقل خودشان را دارند.
    const categories = [
      { label: "همه", groupTitle: null },
      ...STORE_FAQ_GROUPS.map(group => ({
        label: group.title,
        groupTitle: group.title,
      })),
    ];
    let activeCategory = "همه";

    const categoryBar = document.createElement("div");
    categoryBar.className = "store-faq-categories";
    categoryBar.setAttribute("aria-label", "دسته‌بندی سؤالات");

    const list = document.createElement("div");
    list.className = "store-faq-list";
    const empty = document.createElement("p");
    empty.className = "store-faq-empty";
    empty.textContent = "سؤالی با این عبارت پیدا نشد.";

    const renderQuestions = () => {
      list.replaceChildren();
      let count = 0;
      const normalizeFaqSearch = value => String(value || "")
        .toLocaleLowerCase("fa")
        .replace(/[يى]/g, "ی")
        .replace(/ك/g, "ک")
        .replace(/[\u064B-\u065F\u0670]/g, "")
        .replace(/[\u200c\u200f\u200e]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      // جست‌وجوی زنده حرف‌به‌حرف؛ با هر ورودی، همان عبارت تایپ‌شده بررسی می‌شود.
      const query = normalizeFaqSearch(search.value);
      STORE_FAQ_GROUPS.forEach(group => {
        const category = categories.find(item => item.label === activeCategory);
        if (category && category.groupTitle && category.groupTitle !== group.title) return;

        group.items.forEach(([question, answer]) => {
          const searchableText = normalizeFaqSearch(`${question} ${answer} ${group.title}`);
          if (query && !searchableText.includes(query)) return;
          count += 1;
          const details = document.createElement("details");
          details.className = "store-faq-item";
          const summary = document.createElement("summary");
          summary.textContent = question;
          const response = document.createElement("div");
          response.className = "store-faq-answer";
          response.textContent = answer;
          details.append(summary, response);
          list.appendChild(details);
        });
      });
      empty.hidden = count !== 0;
      list.hidden = count === 0;
    };

    categories.forEach(category => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "store-faq-category";
      button.textContent = category.label;
      button.setAttribute("aria-pressed", String(category.label === activeCategory));
      button.addEventListener("click", () => {
        activeCategory = category.label;
        categoryBar.querySelectorAll("button").forEach(item => {
          item.setAttribute("aria-pressed", String(item === button));
        });
        renderQuestions();
      });
      categoryBar.appendChild(button);
    });

    // بدون نیاز به زدن Enter؛ نتایج هم‌زمان با تایپ هر حرف به‌روز می‌شوند.
    search.addEventListener("input", renderQuestions);
    search.addEventListener("compositionend", renderQuestions);

    const footer = document.createElement("p");
    footer.className = "store-faq-footer";
    footer.append("پاسخ پرسش خود را پیدا نکردید؟ با ");
    const supportLink = document.createElement("a");
    supportLink.href = "#supportFloatPanel";
    supportLink.textContent = "پشتیبانی";
    supportLink.className = "store-faq-support-link";
    supportLink.addEventListener("click", event => {
      event.preventDefault();
      const modal = document.getElementById("adminStorePageModal");
      if (modal) closeModal(modal);
      const supportButton = document.getElementById("supportFloatButton");
      const supportPanel = document.getElementById("supportFloatPanel");
      if (supportButton && supportPanel && supportPanel.hidden) {
        supportButton.click();
      } else if (supportPanel) {
        supportPanel.hidden = false;
      }
    });
    footer.append(supportLink, " تماس بگیرید.");

    faq.append(heading, searchWrap, categoryBar, list, empty, footer);
    container.appendChild(faq);
    renderQuestions();
  }

  function applyStorePages() {
    const pages = readStorage("storePages", {});
    const about = document.querySelector("#about p");
    if (about && pages.about) about.textContent = pages.about;

    const contactSection = document.querySelector(".footer-contact");
    if (contactSection) {
      contactSection.id = "contact";
      let note = contactSection.querySelector(".admin-contact-description");
      if (pages.contact) {
        if (!note) {
          note = document.createElement("p");
          note.className = "admin-contact-description";
          const heading = contactSection.querySelector("h3");
          if (heading) heading.insertAdjacentElement("afterend", note);
          else contactSection.prepend(note);
        }
        note.textContent = pages.contact;
      } else if (note) note.remove();
    }

    const pageKeys = {
      "راهنمای خرید": "buying",
      "روش‌های ارسال": "shipping",
      "سؤالات متداول": "faq",
      "سوالات متداول": "faq",
      "پیگیری سفارش": "orders",
      "فروش عمده": "wholesale",
    };
    document.querySelectorAll(".footer-services a, .support-faq-link").forEach((link) => {
      const key = link.id === "footerFaqLink" ? "faq" : pageKeys[link.textContent.trim()];
      if (!key || link.dataset.pageDialogBound === "true") return;
      link.dataset.pageDialogBound = "true";
      link.addEventListener("click", (event) => {
        event.preventDefault();
        if (link.classList.contains("support-faq-link")) {
          const supportButton = document.getElementById("supportFloatButton");
          const supportPanel = document.getElementById("supportFloatPanel");
          // از همان دکمهٔ اصلی استفاده می‌کنیم تا پنل و آیکون با هم به حالت بسته برگردند.
          if (supportButton && supportPanel && !supportPanel.hidden) {
            supportButton.click();
          }
        }
        if (key === "orders") {
          const profile = document.getElementById("profileBtn");
          if (profile && profile.style.display !== "none") profile.click();
          else alert("برای پیگیری سفارش، ابتدا وارد حساب کاربری شوید.");
          return;
        }
        const savedPages = readStorage("storePages", {}) || {};
        const content =
          savedPages[key] || "هنوز توضیحی برای این بخش ثبت نشده است.";
        let modal = document.getElementById("adminStorePageModal");
        if (!modal) {
          modal = document.createElement("div");
          modal.id = "adminStorePageModal";
          modal.className = "modal";
          modal.innerHTML =
            '<div class="modal-box" dir="rtl"><button class="close-modal" data-close="adminStorePageModal" type="button" aria-label="بستن">×</button><h2 id="adminStorePageTitle"></h2><div id="adminStorePageContent"></div></div>';
          document.body.appendChild(modal);
          modal.addEventListener("click", (e) => {
            if (e.target === modal) closeModal(modal);
          });
          modal
            .querySelector("[data-close]")
            .addEventListener("click", () => closeModal(modal));
        }
        document.getElementById("adminStorePageTitle").textContent =
          link.textContent.trim();
        const contentBox = document.getElementById("adminStorePageContent");
        contentBox.replaceChildren();
        if (key === "faq") {
          const defaultFaqIntro = "پاسخ پرسش‌های پرتکرار را اینجا وارد کنید.";
          renderStoreFaq(contentBox, content === defaultFaqIntro ? "" : content);
        } else {
          const description = document.createElement("p");
          description.textContent = content;
          contentBox.appendChild(description);
        }
        if (key === "shipping") {
          const shippingFeature = document.createElement("section");
          shippingFeature.className = "shipping-page-feature";
          shippingFeature.setAttribute("aria-labelledby", "shippingPageFeatureTitle");
          const shippingSettings = getStoreSettings();
          const configuredMethods = Array.isArray(shippingSettings.shippingMethods)
            ? shippingSettings.shippingMethods
            : [];
          const shippingDefaults = [
            { id: "postex", name: "پستکس (پست کتاب)", description: "ارسال کتاب از طریق پستکس", icon: "📚", animation: "shipping-package" },
            { id: "pishtaz", name: "پست پیشتاز", description: "ارسال از طریق شرکت پست", icon: "🚚", animation: "shipping-truck" },
            { id: "tapin", name: "تاپین", description: "ارسال از طریق سامانه تاپین", icon: "📦", animation: "shipping-search" },
          ];
          const methodCards = shippingDefaults.map((method) => {
            const saved = configuredMethods.find((item) => item && item.id === method.id);
            return { ...method, ...(saved || {}) };
          }).filter((method) => method.enabled !== false);
          shippingFeature.innerHTML = `
            <div class="shipping-page-feature-heading">
              <span class="shipping-page-feature-kicker">خرید آسان، ارسال مطمئن</span>
              <h2 id="shippingPageFeatureTitle">روش‌های ارسال سفارش</h2>
              <p>روش مناسب را هنگام ثبت سفارش انتخاب کن.</p>
            </div>
            <div class="shipping-page-feature-grid">
              ${methodCards.map((method) => `<article class="shipping-page-feature-card">
                <span class="shipping-page-feature-icon ${method.animation}" aria-hidden="true">${method.icon}</span>
                <div><h3>${escapeHTML(method.name)}</h3><p>${escapeHTML(method.description || "توضیحی برای این روش ثبت نشده است.")}</p></div>
              </article>`).join("")}
            </div>`;
          if (!methodCards.length) {
            const empty = document.createElement("p");
            empty.className = "shipping-page-empty";
            empty.textContent = "در حال حاضر روش ارسالی فعال نیست. لطفاً با پشتیبانی تماس بگیرید.";
            shippingFeature.appendChild(empty);
          }
          contentBox.appendChild(shippingFeature);
        }
        if (key === "wholesale") {
          const phone = String(
            savedPages.wholesalePhone || getStoreSettings().storePhone || "",
          ).trim();
          if (phone) {
            const phoneLine = document.createElement("p");
            const phoneLink = document.createElement("a");
            phoneLink.href = `tel:${phone.replace(/[^+\d]/g, "")}`;
            phoneLink.textContent = phone;
            phoneLine.append("شماره تماس انتشارات: ", phoneLink);
            contentBox.appendChild(phoneLine);
          } else {
            const note = document.createElement("p");
            note.textContent = "شماره تماس هنوز ثبت نشده است.";
            contentBox.appendChild(note);
          }
          const messengers = [
            ["واتساپ", savedPages.wholesaleWhatsapp],
            ["ایتا", savedPages.wholesaleEitaa],
            ["بله", savedPages.wholesaleBale],
          ];
          const links = document.createElement("div");
          links.style.cssText =
            "display:flex;flex-wrap:wrap;gap:10px;margin-top:14px";
          messengers.forEach(([label, rawUrl]) => {
            const url = String(rawUrl || "").trim();
            if (!/^https?:\/\//i.test(url)) return;
            const button = document.createElement("a");
            button.href = url;
            button.target = "_blank";
            button.rel = "noopener noreferrer";
            button.textContent = `پیام در ${label}`;
            button.style.cssText =
              "display:inline-flex;align-items:center;justify-content:center;padding:10px 14px;border-radius:9px;background:#18a7a0;color:#fff;text-decoration:none;font-weight:700";
            links.appendChild(button);
          });
          if (links.childElementCount) contentBox.appendChild(links);
        }
        openModal(modal);
      });
    });
  }

  function applyFooterSettingsAndExtras() {
    applyFooterSettings();
    renderStoreCategories();
    renderStoreBanner();
    applyStorePages();
  }
  applyFooterSettingsAndExtras();
  // =====================================================
  // وضعیت اولیه
  // =====================================================

  updateProfileUI();
  updateCartCount();
  document.querySelectorAll(".featured-view-all").forEach((button) => {
    button.addEventListener("click", function () {
      const target = this.dataset.target;
      let matching = getVisibleProducts();
      if (target === "newProducts") {
        matching = matching.filter(
          (product) =>
            product.isNew === true ||
            product.isNew === "yes" ||
            product.isNew === "true",
        );
      } else if (target === "bestSellers") {
        const marked = matching.filter(
          (product) => product.isBestSeller || Number(product.salesCount) > 0,
        );
        matching = (marked.length ? marked : matching.slice(0, 3)).sort(
          (a, b) => Number(b.salesCount || 0) - Number(a.salesCount || 0),
        );
      } else if (target === "specialOffers") {
        matching = matching.filter(
          (product) =>
            product.isSpecialOffer === true ||
            product.isSpecialOffer === "yes" ||
            product.isSpecialOffer === "true",
        );
      }
      showingAllProducts = true;
      renderProducts(matching);
      const title = document.getElementById("productsTitle");
      if (title)
        title.textContent =
          target === "newProducts"
            ? "محصولات جدید"
            : target === "specialOffers"
              ? "فروش ویژه"
              : "محصولات پرفروش";
      document
        .getElementById("products")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  // =====================================================
  // بخش کتاب‌های علوم دینی در همان محدوده اصلی فروشگاه
  // این بخش باید به products، cart و توابع ثبت سفارش اصلی دسترسی داشته باشد.
  // =====================================================
  // =====================================================
  // بخش اختصاصی کتاب‌های علوم دینی
  // =====================================================
  (function initReligiousCurriculum(){
    const root = document.getElementById("religiousCurriculum");
    if (!root) return;

    const audienceStep = document.getElementById("curriculumAudienceStep");
    const yearStep = document.getElementById("curriculumYearStep");
    const booksStep = document.getElementById("curriculumBooksStep");
    const yearsBox = document.getElementById("curriculumYears");
    const grid = document.getElementById("curriculumBookGrid");
    const $c = (id) => document.getElementById(id);
    if (!audienceStep || !yearStep || !booksStep || !yearsBox || !grid) return;

    let audience = "";
    let year = "";
    let selected = new Set();

    function getCurriculumProducts() {
      return (products || []).filter((product) =>
        product && product.isCurriculumBook &&
        product.curriculumAudience === audience &&
        String(product.curriculumYear) === String(year) &&
        product.status !== "inactive"
      );
    }

    function showYears(value) {
      audience = value;
      year = "";
      selected.clear();
      audienceStep.hidden = true;
      booksStep.hidden = true;
      yearStep.hidden = false;

      const count = audience === "brothers" ? 12 : 8;
      $c("curriculumYearTitle").textContent = `۲. سال تحصیلی ${audience === "brothers" ? "برادران" : "خواهران"} را انتخاب کنید`;
      yearsBox.innerHTML = Array.from({ length: count }, (_, index) =>
        `<button type="button" class="curriculum-year-btn" data-curriculum-year="${index + 1}">سال ${index + 1}</button>`
      ).join("") + '<button type="button" class="curriculum-year-btn curriculum-hadith-btn" data-curriculum-year="hadith">دوره حدیث</button>';

      // کلیک سال‌ها از طریق شنونده ثابت روی ظرف سال‌ها دریافت می‌شود.
      // بنابراین حتی پس از بازسازی دکمه‌ها نیز رویداد کلیک از بین نمی‌رود.
    }

    function renderBooks() {
      const items = getCurriculumProducts();
      // هیچ کتابی به‌صورت پیش‌فرض انتخاب نمی‌شود؛ کاربر فقط مواردی را که تیک می‌زند می‌خرد.
      selected = new Set();
      yearStep.hidden = true;
      booksStep.hidden = false;
      $c("curriculumBooksTitle").textContent = year === "hadith" ? "کتاب‌های دوره حدیث" : `کتاب‌های سال ${year}`;
      $c("curriculumBooksCount").textContent = `${items.length.toLocaleString("fa-IR")} کتاب`;
      $c("curriculumEmpty").hidden = items.length > 0;
      grid.innerHTML = items.map((product) => `
        <article class="curriculum-book-card ${product.isDemoCurriculumBook ? "is-demo" : ""}">
          <label class="curriculum-book-select" aria-label="انتخاب ${escapeHTML(product.name)} برای خرید">
            <input type="checkbox" class="curriculum-book-check" value="${escapeHTML(product.id)}" ${product.isDemoCurriculumBook ? "disabled" : ""}>
          </label>
          <span class="curriculum-book-cover">${product.image ? `<img src="${escapeHTML(product.image)}" alt="جلد ${escapeHTML(product.name)}">` : escapeHTML(product.icon || "📚")}</span>
          <span class="curriculum-book-info"><strong>${escapeHTML(product.name)}</strong><small>${formatPrice(product.price)} تومان</small>${product.isDemoCurriculumBook ? "<em>نمونه نمایشی · قابل خرید نیست</em>" : ""}</span>
          <button class="curriculum-book-view view-product" type="button" data-id="${escapeHTML(product.id)}">مشاهده</button>
        </article>`).join("");
      updateSelected();
    }

    function updateSelected() {
      const available = Array.from(grid.querySelectorAll(".curriculum-book-check:not(:disabled)"));
      selected = new Set(available.filter((input) => input.checked).map((input) => String(input.value)));
      $c("curriculumSelectedCount").textContent = selected.size.toLocaleString("fa-IR");
      $c("curriculumSelectAll").checked = available.length > 0 && selected.size === available.length;
      $c("curriculumBuySelected").disabled = selected.size === 0;
      $c("curriculumBuyAll").disabled = available.length === 0;
    }

    // خرید از این بخش باید فقط شامل کتاب‌های انتخاب‌شده باشد؛
    // اقلام قدیمی سبد خرید نباید وارد مرحله تأیید این سفارش شوند.
    function directBuy(all) {
      const items = getCurriculumProducts().filter((product) =>
        !product.isDemoCurriculumBook && (all || selected.has(String(product.id)))
      );
      if (!items.length) {
        alert("کتابی برای خرید انتخاب نشده است.");
        return;
      }

      const inventory = readStorage("productInventory", {});
      const unavailable = items.find((product) => {
        const stockValue = product.stock ?? inventory[String(product.id)];
        const stock = stockValue === undefined || stockValue === null || stockValue === "" ? NaN : Number(stockValue);
        return Number.isFinite(stock) && stock < 1;
      });
      if (unavailable) {
        alert(`موجودی کتاب «${unavailable.name}» کافی نیست.`);
        return;
      }

      // سبد مخصوص این خرید را از ابتدا فقط با موارد انتخاب‌شده می‌سازیم.
      cart = items.map((product) => ({
        id: product.id,
        name: product.name,
        price: Number(product.price) || 0,
        image: product.image || "",
        icon: product.icon || "📚",
        quantity: 1,
      }));

      saveCart();
      updateCartCount();
      renderCart();
      openOrderInfo();
    }

    // انتخاب سال؛ شنونده روی ظرف ثابت است و برای همه دکمه‌های پویا کار می‌کند.
    yearsBox.addEventListener("click", (event) => {
      const button = event.target.closest("[data-curriculum-year]");
      if (!button || !yearsBox.contains(button)) return;
      year = button.dataset.curriculumYear;
      renderBooks();
    });

    // انتخاب گروه تحصیلی؛ رویداد مستقیماً روی بخش انتخاب گروه ثبت می‌شود.
    audienceStep.querySelectorAll("[data-curriculum-audience]").forEach((button) => {
      button.addEventListener("click", () => showYears(button.dataset.curriculumAudience));
    });

    // کلیک روی هر قسمت کارت به‌جز دکمه «مشاهده»، کتاب را انتخاب یا از انتخاب خارج می‌کند.
    grid.addEventListener("click", (event) => {
      const viewButton = event.target.closest(".curriculum-book-view");
      if (viewButton) return;

      const card = event.target.closest(".curriculum-book-card");
      if (!card || !grid.contains(card)) return;

      // خود مربع انتخاب رفتار طبیعی و مستقل خودش را حفظ می‌کند.
      if (event.target.closest(".curriculum-book-select, .curriculum-book-check")) return;

      const checkbox = card.querySelector(".curriculum-book-check");
      if (!checkbox || checkbox.disabled) return;

      checkbox.checked = !checkbox.checked;
      updateSelected();
    });

    grid.addEventListener("change", (event) => {
      if (event.target.classList.contains("curriculum-book-check")) updateSelected();
    });
    $c("curriculumBackAudience").addEventListener("click", () => {
      yearStep.hidden = true;
      booksStep.hidden = true;
      audienceStep.hidden = false;
    });
    $c("curriculumBackYear").addEventListener("click", () => {
      booksStep.hidden = true;
      yearStep.hidden = false;
    });
    $c("curriculumSelectAll").addEventListener("change", (event) => {
      grid.querySelectorAll(".curriculum-book-check:not(:disabled)").forEach((input) => {
        input.checked = event.target.checked;
      });
      updateSelected();
    });
    $c("curriculumBuyAll").addEventListener("click", () => directBuy(true));
    $c("curriculumBuySelected").addEventListener("click", () => directBuy(false));

    document.querySelectorAll('a[href="#religiousCurriculum"]').forEach((link) => {
      link.addEventListener("click", () => {
        document.body.classList.add("curriculum-page-mode");
        setTimeout(() => root.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
      });
    });
    document.querySelectorAll('.menu-content nav a:not([href="#religiousCurriculum"])').forEach((link) => {
      link.addEventListener("click", () => document.body.classList.remove("curriculum-page-mode"));
    });
  })();

  // نمایش اولیه: حداکثر ۹ محصول واقعی و فعال در صفحه اصلی.
  const initialProducts = isAllProductsPage
    ? getVisibleProducts()
    : getHomeProducts();
  renderProducts(initialProducts);
  renderFeaturedSections();
  const initialProductsTitle = document.getElementById("productsTitle");
  if (initialProductsTitle)
    initialProductsTitle.textContent = isPublisherBooksPage
      ? `کتاب‌های ${publisherPageName}`
      : isAllProductsPage
        ? (relatedCategoryFromUrl ? relatedCategoryFromUrl : "همه محصولات فروشگاه")
        : "محصولات فروشگاه";
  renderFavorites();


});

/* گفت‌وگوی پشتیبانی آزمایشی؛ ذخیره محلی در همین مرورگر */
(function () {
  const STORAGE_KEY = "olulalbabSupportMessages";
  const read = () => {
    try {
      const v = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(v) ? v : [];
    } catch (_) {
      return [];
    }
  };
  const write = (v) => localStorage.setItem(STORAGE_KEY, JSON.stringify(v));
  const currentUser = () => ({
    phone: (localStorage.getItem("userPhone") || "").trim(),
    name: (localStorage.getItem("userName") || "مشتری").trim() || "مشتری",
  });
  const userKey = () => {
    const u = currentUser();
    return u.phone || "browser-" + location.origin;
  };
  const esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const stamp = (v) => {
    try {
      return new Date(v).toLocaleString("fa-IR", {
        dateStyle: "short",
        timeStyle: "short",
      });
    } catch (_) {
      return "";
    }
  };
  const attachmentMarkup = (files) =>
    (files || [])
      .map((f) =>
        f.type && f.type.startsWith("image/")
          ? `<a class="support-attachment" href="${f.data}" target="_blank" rel="noopener"><img src="${f.data}" alt="${esc(f.name)}"><span>${esc(f.name)}</span></a>`
          : `<a class="support-attachment" href="${f.data}" download="${esc(f.name)}">📎 ${esc(f.name)}</a>`,
      )
      .join("");
  function renderMessages(target) {
    if (!target) return;
    const msgs = read().filter((m) => m.userKey === userKey());
    const welcomeMessage = target.id === "supportFloatMessages"
      ? `<div class="support-welcome-message"><strong>سلام! به پشتیبانی کتاب رحمانی خوش آمدید 🌱</strong> خوشحالیم که همراه ما هستید. اگر در حال حاضر آنلاین نیستیم، می‌توانید از راه‌های ارتباطی ما با پشتیبانی در تماس باشید. همچنین می‌توانید همین‌جا پیام بگذارید تا در اولین فرصت پاسخگوی شما باشیم. اگر درباره محصولات، ثبت سفارش، خرید یا پیگیری سفارش خود سؤالی دارید، با کمال میل راهنمایی‌تان می‌کنیم.<span>کتاب رحمانی؛ همراه شما در مسیر دانایی و آگاهی 🌿</span></div>`
      : "";
    target.innerHTML = welcomeMessage + (msgs.length
      ? msgs
          .map(
            (m) =>
              `<div class="support-message ${m.from === "admin" ? "admin" : "customer"}">${esc(m.text)}${attachmentMarkup(m.attachments)}<time>${m.from === "admin" ? "پشتیبانی" : "شما"} · ${stamp(m.createdAt)}${m.editedAt ? " · ویرایش‌شده" : ""}</time></div>`,
          )
          .join("")
      : (target.id === "supportFloatMessages" ? "" : '<p class="support-empty">هنوز گفت‌وگویی ثبت نشده است. پیام خود را بنویسید تا شروع کنیم.</p>'));
    target.scrollTop = target.scrollHeight;
  }
  function renderAll() {
    renderMessages(document.getElementById("supportFloatMessages"));
  }
  function send(text, files) {
    const value = String(text || "").trim();
    if (!value && !(files || []).length) return;
    const u = currentUser();
    const all = read();
    all.push({
      id: "m-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
      userKey: userKey(),
      name: u.name,
      phone: u.phone,
      from: "customer",
      text: value,
      attachments: files || [],
      createdAt: new Date().toISOString(),
    });
    try {
      write(all);
    } catch (_) {
      alert("حجم فایل‌ها زیاد است. لطفاً فایل کوچک‌تری انتخاب کنید.");
      return false;
    }
    renderAll();
    return true;
  }
  const pending = new Map();
  function setupComposer(formId, inputId, attachmentId, pendingId) {
    const form = document.getElementById(formId);
    if (!form) return;
    const input = document.getElementById(inputId),
      attachment = document.getElementById(attachmentId),
      preview = document.getElementById(pendingId);
    let selected = [];
    // Enter پیام را ارسال می‌کند؛ Shift+Enter برای رفتن به خط بعدی باقی می‌ماند.
    input?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      // هنگام ارسال پیام، پنجره شکلک‌ها نیز بسته شود.
      closeEmojiPicker();
      if (typeof form.requestSubmit === "function") form.requestSubmit();
      else form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    const emojiToggle = form.querySelector(".support-emoji-toggle"),
      emojiPicker = form.querySelector(".support-emoji-picker");
    const supportEmojis = [
      "👋", "😊", "🙂", "😃", "😄", "😁", "🙋‍♂️", "🙋‍♀️", "🌹", "✨",
      "🙏", "❤️", "💚", "💙", "🤝", "🌷", "🥰", "😇", "💐", "⭐",
      "🛒", "🛍️", "📦", "🧾", "📝", "📚", "📖", "🏷️", "💳", "💰",
      "💵", "💴", "🏦", "🧮", "🔍", "🔎", "📋", "📌", "☑️", "✅",
      "🚚", "🚛", "📮", "📬", "🏠", "📍", "🕒", "⏳", "🎁", "🛵",
      "📕", "📗", "📘", "📙", "📔", "📒", "🗂️", "🖊️", "🖋️", "🕌",
      "❓", "❔", "💬", "🗨️", "📞", "☎️", "💡", "👀", "🤔", "🙌",
      "😔", "😕", "😟", "😅", "😍", "👍", "👌", "👏", "🌟", "⚠️"
    ];
    const closeEmojiPicker = () => {
      if (!emojiPicker || emojiPicker.hidden) return;
      emojiPicker.classList.remove("is-open");
      emojiToggle?.setAttribute("aria-expanded", "false");
      window.setTimeout(() => {
        if (!emojiPicker.classList.contains("is-open")) emojiPicker.hidden = true;
      }, 170);
    };
    if (emojiPicker && !emojiPicker.dataset.ready) {
      emojiPicker.innerHTML = supportEmojis.map(emoji =>
        `<button type="button" class="support-emoji-item" data-support-emoji="${emoji}" aria-label="${emoji}">${emoji}</button>`
      ).join("");
      emojiPicker.dataset.ready = "true";
    }
    emojiToggle?.addEventListener("click", () => {
      if (!emojiPicker) return;
      if (!emojiPicker.hidden) {
        closeEmojiPicker();
        return;
      }
      emojiPicker.hidden = false;
      emojiToggle.setAttribute("aria-expanded", "true");
      requestAnimationFrame(() => emojiPicker.classList.add("is-open"));
    });
    emojiPicker?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-support-emoji]");
      if (!button || !input) return;
      const emoji = button.dataset.supportEmoji;
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;
      input.setRangeText(emoji, start, end, "end");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
    });
    document.addEventListener("click", (event) => {
      if (
        emojiPicker && !emojiPicker.hidden &&
        !emojiPicker.contains(event.target) &&
        !emojiToggle?.contains(event.target)
      ) {
        closeEmojiPicker();
      }
    });
    emojiPicker?.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeEmojiPicker();
        emojiToggle?.focus();
      }
    });
    form.querySelector("[data-support-attachment]")?.addEventListener("click", () => {
      attachment?.click();
    });
    function paint() {
      preview.innerHTML = selected
        .map(
          (f, i) =>
            `<div class="support-pending-item"><span>${esc(f.name)}</span><button type="button" data-remove-file="${i}" aria-label="حذف فایل">×</button></div>`,
        )
        .join("");
    }
    async function addFiles(fileList) {
      for (const f of Array.from(fileList || [])) {
        if (selected.length >= 3) {
          alert("حداکثر ۳ فایل برای هر پیام می‌توانید بفرستید.");
          break;
        }
        if (f.size > 1500 * 1024) {
          alert("حجم هر فایل باید کمتر از ۱٫۵ مگابایت باشد.");
          continue;
        }
        try {
          const data = await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = reject;
            r.readAsDataURL(f);
          });
          selected.push({
            name: f.name,
            type: f.type || "application/octet-stream",
            data,
          });
        } catch (_) {
          alert("خواندن فایل با مشکل روبه‌رو شد.");
        }
      }
      paint();
    }
    attachment?.addEventListener("change", () => {
      addFiles(attachment.files);
      attachment.value = "";
    });
    preview?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-remove-file]");
      if (b) {
        selected.splice(Number(b.dataset.removeFile), 1);
        paint();
      }
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (send(input.value, selected)) {
        input.value = "";
        selected = [];
        paint();
      }
    });
  }
  const btn = document.getElementById("supportFloatButton"),
    panel = document.getElementById("supportFloatPanel"),
    close = document.getElementById("supportFloatClose");

  let supportPanelAnimationToken = 0;
  function openSupportPanel() {
    if (!btn || !panel || !panel.hidden) return;
    supportPanelAnimationToken++;
    panel.hidden = false;
    panel.classList.remove("is-closing", "is-open");
    panel.classList.add("is-opening");
    btn.classList.remove("is-closing");
    btn.classList.add("is-open");
    btn.setAttribute("aria-expanded", "true");
    renderAll();
    // ابتدا حالت کوچک پنل ثبت می‌شود و سپس از محل دکمه به‌آرامی باز می‌شود.
    void panel.offsetWidth;
    requestAnimationFrame(() => {
      if (!panel.hidden) {
        panel.classList.remove("is-opening");
        panel.classList.add("is-open");
      }
    });
  }
  function closeSupportPanel() {
    if (!panel || panel.hidden || panel.classList.contains("is-closing")) return;
    const token = ++supportPanelAnimationToken;
    panel.classList.remove("is-opening", "is-open");
    panel.classList.add("is-closing");
    // آیکون همان لحظه کلیک به حالت پیام برمی‌گردد و با زمان بسته‌شدن پنجره هماهنگ است.
    btn?.classList.remove("is-open");
    btn?.classList.add("is-closing");
    btn?.setAttribute("aria-expanded", "false");
    const finishClose = (event) => {
      if (event && (event.target !== panel || event.propertyName !== "transform")) return;
      if (token !== supportPanelAnimationToken) return;
      panel.removeEventListener("transitionend", finishClose);
      panel.hidden = true;
      panel.classList.remove("is-closing", "is-opening", "is-open");
      btn?.classList.remove("is-open", "is-closing");
    };
    panel.addEventListener("transitionend", finishClose);
    // پشتیبان برای مرورگرهایی که transitionend را اجرا نمی‌کنند.
    window.setTimeout(() => finishClose(), 800);
  }

  if (btn && panel)
    btn.addEventListener("click", () => {
      if (panel.hidden) openSupportPanel();
      else closeSupportPanel();
    });
  if (close && panel)
    close.addEventListener("click", closeSupportPanel);
  setupComposer(
    "supportFloatForm",
    "supportFloatInput",
    "supportFloatAttachment",
    "supportFloatPending",
  );
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) renderAll();
    if (["loyaltyCustomers", "loyaltyHistory", "loyaltyRewardRequests", "loyaltySettings", "orders"].includes(e.key) && document.getElementById("accountLoyaltyView")?.classList.contains("active")) renderLoyaltyAccount();
  });


})();

document.addEventListener("DOMContentLoaded", function initCurriculumCatalog(){
  // فهرست دانلودی کتاب‌های علوم دینی؛ فایل‌ها در IndexedDB نگهداری می‌شوند.
  const panel = document.getElementById("curriculumCatalog");
  if (!panel || !("indexedDB" in window)) return;
  const request = indexedDB.open("olulalbabSharedFiles", 1);
  request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains("catalogs")) request.result.createObjectStore("catalogs", { keyPath: "type" });
  };
  request.onsuccess = () => {
    const db = request.result;
    const tx = db.transaction("catalogs", "readonly");
    const getAll = tx.objectStore("catalogs").getAll();
    getAll.onsuccess = () => {
      const files = (getAll.result || []).filter(item => item && item.blob instanceof Blob);
      if (!files.length) return;
      const title = files.find(item => item.title)?.title;
      const description = files.find(item => item.description)?.description;
      if (title) document.getElementById("curriculumCatalogTitle").textContent = title;
      if (description) document.getElementById("curriculumCatalogDescription").textContent = description;
      const actions = document.getElementById("curriculumCatalogActions");
      actions.innerHTML = "";
      files.sort((a,b) => a.type === "pdf" ? -1 : 1);
      files.forEach(item => {
        const link = document.createElement("a");
        link.className = "curriculum-catalog-download " + (item.type === "pdf" ? "pdf" : "excel");
        link.href = URL.createObjectURL(item.blob);
        link.download = item.name || (item.type === "pdf" ? "catalog.pdf" : "catalog.xlsx");
        const downloadArrow = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="preview-icon catalog-download-arrow" aria-hidden="true"><path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/></svg>';
        link.innerHTML = item.type === "pdf"
          ? '<span class="catalog-file-icon">PDF</span><span><strong>دریافت فایل PDF</strong><small>فهرست کتاب‌ها</small></span>' + downloadArrow
          : '<span class="catalog-file-icon">X</span><span><strong>دریافت فایل Excel</strong><small>فهرست کتاب‌ها</small></span>' + downloadArrow;
        actions.appendChild(link);
      });
      panel.hidden = false;
    };
    tx.oncomplete = () => db.close();
  };
});

