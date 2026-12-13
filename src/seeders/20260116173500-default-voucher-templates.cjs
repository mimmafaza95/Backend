"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    // Default colors matching frontend defaults
    const defaultColors = JSON.stringify({
      headerColor: "#567FE6",
      textColor: "#334155",
      backgroundColor: "#FFFFFF",
      accentColor: "#10B981",
      borderColor: "#E2E8F0",
    });

    // ============================================
    // TEMPLATES TANPA PASSWORD (isPassword = false)
    // ============================================

    // Template 1: Modern (tanpa password)
    const modernNoPassword = `<div class="isp:w-full isp:border isp:border-slate-200 isp:rounded-lg isp:overflow-hidden isp:relative isp:shadow-sm isp:bg-white">
  <div style="background-color: {{headerColor}}" class="isp:flex isp:text-white isp:w-full isp:items-center isp:px-3 isp:py-1.5 isp:justify-between isp:gap-2">
    <div class="isp:text-[9px] isp:font-semibold isp:uppercase isp:tracking-wider isp:whitespace-nowrap">Voucher Wifi</div>
    <div class="isp:truncate isp:flex-1 isp:min-w-0 isp:text-right isp:text-[9px] isp:opacity-90">{{vendorName}}</div>
  </div>
  <div class="isp:flex isp:p-3" style="background-color: {{backgroundColor}}">
    <div class="isp:w-1/2 isp:flex isp:flex-col isp:gap-1">
      <div class="isp:text-[8px] isp:uppercase isp:font-semibold" style="color: {{accentColor}}">Kode Voucher</div>
      <div class="isp:font-black isp:text-sm isp:leading-none" style="color: {{textColor}}">{{voucherCode}}</div>
    </div>
    <div class="isp:w-1/2 isp:flex isp:flex-col isp:items-end isp:justify-between">
      <img src="{{vendorLogo}}" class="isp:w-8 isp:h-8 isp:object-contain isp:mb-1 isp:opacity-80" alt="Logo">
      <div class="isp:text-right">
        <div class="isp:font-black isp:text-sm" style="color: {{textColor}}">{{price}}</div>
        <div class="isp:text-[8px] isp:opacity-80 isp:truncate isp:max-w-[100px]" style="color: {{textColor}}">{{description}}</div>
      </div>
    </div>
  </div>
</div>`;

    // Template 2: Classic (tanpa password)
    const classicNoPassword = `<div class="isp:w-full isp:border-2 isp:rounded-md isp:overflow-hidden isp:shadow-md" style="border-color: {{borderColor}}; background-color: {{backgroundColor}}">
  <div style="background-color: {{headerColor}}" class="isp:text-white isp:text-center isp:py-2 isp:px-3">
    <div class="isp:text-xs isp:font-semibold isp:uppercase truncate">{{vendorName}}</div>
    <div class="isp:text-[8px] isp:opacity-80">Voucher Internet</div>
  </div>
  <div class="isp:p-4 isp:text-center">
    <div class="isp:text-[8px] isp:uppercase isp:font-semibold isp:mb-1" style="color: {{accentColor}}">Kode Akses</div>
    <div class="isp:font-black isp:text-xl isp:tracking-wider isp:mb-2" style="color: {{textColor}}">{{voucherCode}}</div>
    <div class="isp:flex isp:justify-between isp:items-center isp:pt-2" style="border-top: 1px solid {{borderColor}}">
      <div class="isp:text-left">
        <div class="isp:text-[8px] isp:opacity-60" style="color: {{textColor}}">Harga</div>
        <div class="isp:font-semibold isp:text-sm" style="color: {{textColor}}">{{price}}</div>
      </div>
      <div class="isp:text-right">
        <div class="isp:text-[8px] isp:opacity-60" style="color: {{textColor}}">Durasi</div>
        <div class="isp:font-semibold isp:text-sm" style="color: {{textColor}}">{{description}}</div>
      </div>
    </div>
  </div>
</div>`;

    // Template 3: Minimal (tanpa password)
    const minimalNoPassword = `<div class="isp:w-full isp:p-4 isp:rounded-xl isp:shadow-lg" style="background-color: {{backgroundColor}}; border: 1px solid {{borderColor}}">
  <div class="isp:flex isp:justify-between isp:items-start isp:mb-3">
    <div class="isp:min-w-0 isp:flex-1">
      <div class="isp:text-[8px] isp:uppercase isp:tracking-widest isp:font-semibold" style="color: {{accentColor}}">Voucher</div>
      <div class="isp:text-xs isp:opacity-70 isp:truncate" style="color: {{textColor}}">{{vendorName}}</div>
    </div>
    <img src="{{vendorLogo}}" class="isp:w-6 isp:h-6 isp:object-contain isp:rounded isp:ml-2" alt="Logo">
  </div>
  <div class="isp:mb-3">
    <div class="isp:font-black isp:text-xl isp:tracking-tight" style="color: {{headerColor}}">{{voucherCode}}</div>
  </div>
  <div class="isp:flex isp:justify-between isp:items-end">
    <div>
      <div class="isp:text-[8px] isp:uppercase isp:opacity-50" style="color: {{textColor}}">Harga</div>
      <div class="isp:font-semibold" style="color: {{textColor}}">{{price}}</div>
    </div>
    <div class="isp:text-right">
      <div class="isp:text-[8px] isp:opacity-60" style="color: {{textColor}}">{{description}}</div>
    </div>
  </div>
</div>`;

    // ============================================
    // TEMPLATES DENGAN PASSWORD (isPassword = true)
    // ============================================

    // Template 4: Modern (dengan password)
    const modernWithPassword = `<div class="isp:w-full isp:border isp:border-slate-200 isp:rounded-lg isp:overflow-hidden isp:relative isp:shadow-sm isp:bg-white">
  <div style="background-color: {{headerColor}}" class="isp:flex isp:text-white isp:w-full isp:items-center isp:px-3 isp:py-1.5 isp:justify-between isp:gap-2">
    <div class="isp:text-[9px] isp:font-semibold isp:uppercase isp:tracking-wider isp:whitespace-nowrap">Voucher Wifi</div>
    <div class="isp:truncate isp:flex-1 isp:min-w-0 isp:text-right isp:text-[9px] isp:opacity-90">{{vendorName}}</div>
  </div>
  <div class="isp:flex isp:p-3" style="background-color: {{backgroundColor}}">
    <div class="isp:w-1/2 isp:flex isp:flex-col isp:gap-1">
      <div class="isp:text-[8px] isp:uppercase isp:font-semibold" style="color: {{accentColor}}">Username</div>
      <div class="isp:font-black isp:text-sm isp:leading-none" style="color: {{textColor}}">{{voucherCode}}</div>
      <div class="isp:text-[8px] isp:uppercase isp:font-semibold isp:mt-1" style="color: {{accentColor}}">Password</div>
      <div class="isp:font-black isp:text-sm isp:leading-none" style="color: {{textColor}}">{{password}}</div>
    </div>
    <div class="isp:w-1/2 isp:flex isp:flex-col isp:items-end isp:justify-between">
      <img src="{{vendorLogo}}" class="isp:w-8 isp:h-8 isp:object-contain isp:mb-1 isp:opacity-80" alt="Logo">
      <div class="isp:text-right">
        <div class="isp:font-black isp:text-sm" style="color: {{textColor}}">{{price}}</div>
        <div class="isp:text-[8px] isp:opacity-80 isp:truncate isp:max-w-[100px]" style="color: {{textColor}}">{{description}}</div>
      </div>
    </div>
  </div>
</div>`;

    // Template 5: Classic (dengan password)
    const classicWithPassword = `<div class="isp:w-full isp:border-2 isp:rounded-md isp:overflow-hidden isp:shadow-md" style="border-color: {{borderColor}}; background-color: {{backgroundColor}}">
  <div style="background-color: {{headerColor}}" class="isp:text-white isp:text-center isp:py-2 isp:px-3">
    <div class="isp:text-xs isp:font-semibold isp:uppercase truncate">{{vendorName}}</div>
    <div class="isp:text-[8px] isp:opacity-80">Voucher Internet</div>
  </div>
  <div class="isp:p-4">
    <div class="isp:grid isp:grid-cols-2 isp:gap-3 isp:mb-3">
      <div class="isp:text-center">
        <div class="isp:text-[8px] isp:uppercase isp:font-semibold isp:mb-1" style="color: {{accentColor}}">Username</div>
        <div class="isp:font-black isp:text-base isp:tracking-wider" style="color: {{textColor}}">{{voucherCode}}</div>
      </div>
      <div class="isp:text-center">
        <div class="isp:text-[8px] isp:uppercase isp:font-semibold isp:mb-1" style="color: {{accentColor}}">Password</div>
        <div class="isp:font-black isp:text-base isp:tracking-wider" style="color: {{textColor}}">{{password}}</div>
      </div>
    </div>
    <div class="isp:flex isp:justify-between isp:items-center isp:pt-2" style="border-top: 1px solid {{borderColor}}">
      <div class="isp:text-left">
        <div class="isp:text-[8px] isp:opacity-60" style="color: {{textColor}}">Harga</div>
        <div class="isp:font-semibold isp:text-sm" style="color: {{textColor}}">{{price}}</div>
      </div>
      <div class="isp:text-right">
        <div class="isp:text-[8px] isp:opacity-60" style="color: {{textColor}}">Durasi</div>
        <div class="isp:font-semibold isp:text-sm" style="color: {{textColor}}">{{description}}</div>
      </div>
    </div>
  </div>
</div>`;

    // Template 6: Minimal (dengan password)
    const minimalWithPassword = `<div class="isp:w-full isp:p-4 isp:rounded-xl isp:shadow-lg" style="background-color: {{backgroundColor}}; border: 1px solid {{borderColor}}">
  <div class="isp:flex isp:justify-between isp:items-start isp:mb-3">
    <div class="isp:min-w-0 isp:flex-1">
      <div class="isp:text-[8px] isp:uppercase isp:tracking-widest isp:font-semibold" style="color: {{accentColor}}">Voucher</div>
      <div class="isp:text-xs isp:opacity-70 isp:truncate" style="color: {{textColor}}">{{vendorName}}</div>
    </div>
    <img src="{{vendorLogo}}" class="isp:w-6 isp:h-6 isp:object-contain isp:rounded isp:ml-2" alt="Logo">
  </div>
  <div class="isp:mb-2">
    <div class="isp:text-[8px] isp:uppercase isp:opacity-50 isp:mb-0.5" style="color: {{textColor}}">Username</div>
    <div class="isp:font-black isp:text-xl isp:tracking-tight" style="color: {{headerColor}}">{{voucherCode}}</div>
  </div>
  <div class="isp:mb-3">
    <div class="isp:text-[8px] isp:uppercase isp:opacity-50 isp:mb-0.5" style="color: {{textColor}}">Password</div>
    <div class="isp:font-black isp:text-xl isp:tracking-tight" style="color: {{headerColor}}">{{password}}</div>
  </div>
  <div class="isp:flex isp:justify-between isp:items-end">
    <div>
      <div class="isp:text-[8px] isp:uppercase isp:opacity-50" style="color: {{textColor}}">Harga</div>
      <div class="isp:font-semibold" style="color: {{textColor}}">{{price}}</div>
    </div>
    <div class="isp:text-right">
      <div class="isp:text-[8px] isp:opacity-60" style="color: {{textColor}}">{{description}}</div>
    </div>
  </div>
</div>`;

    // Delete old default templates first
    await queryInterface.bulkDelete("voucher_template", { isDefault: true });

    // Insert new templates
    await queryInterface.bulkInsert("voucher_template", [
      // Tanpa Password (isPassword = false)
      {
        name: "Modern",
        htmlTemplate: modernNoPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: false,
        sortOrder: 1,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Classic",
        htmlTemplate: classicNoPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: false,
        sortOrder: 2,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Minimal",
        htmlTemplate: minimalNoPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: false,
        sortOrder: 3,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
      // Dengan Password (isPassword = true)
      {
        name: "Modern",
        htmlTemplate: modernWithPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: true,
        sortOrder: 1,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Classic",
        htmlTemplate: classicWithPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: true,
        sortOrder: 2,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Minimal",
        htmlTemplate: minimalWithPassword,
        thumbnail: null,
        isDefault: true,
        isActive: true,
        isPassword: true,
        sortOrder: 3,
        companyInformationId: null,
        colors: defaultColors,
        createdAt: now,
        updatedAt: now,
      },
    ]);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete("voucher_template", {
      isDefault: true,
    });
  },
};
