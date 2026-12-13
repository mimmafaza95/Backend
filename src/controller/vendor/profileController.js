import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import __dirname from "../../config/dirname.js";

import dotenv from "dotenv";

import * as Sentry from "@sentry/node";
import VendorSubscription from "../../models/VendorSubscription.js";
import VendorBilling from "../../models/VendorBilling.js";
import { uploadToGallery, deleteFromGallery } from "../../helper/GalleryHelper.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import { generateCodeCustomer } from "../../helper/HelperAll.js";
import UserPermissions from "../../models/UserPermissions.js";
dotenv.config();

export const getProfile = async (req, res) => {
  try {
    const vendors = await Vendor.findOne({
      where: {
        id: req.vendorId,
      },
      include: {
        model: Users,
        attributes: ["name", "email", "role"],
      },
    });
    return res.json({
      success: true,
      data: vendors,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getVendorCode = async (req, res) => {
  try {
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id", "vendorCode", "name"],
    });
    return res.json({ success: true, data: company || null });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const updateProfileUser = async (req, res) => {
  try {
    const { user, type, whatsappNo } = req.body;
    // return res.json(type)
    if (type === "user") {
      if (user.name == "") {
        let error = new Error();
        error.name = "SequelizeValidationError";
        return res.status(400).json({
          success: false,
          message: "SequelizeValidationError",
          error: [
            {
              message: "Nama harus di isi",
              path: "name",
            },
          ],
        });
      }

      await Users.update(
        {
          name: user.name,
        },
        {
          where: {
            id: req.userChildId || req.userId,
          },
        },
      );
      // return res.json(whatsappNo)
      if (whatsappNo) {
        await UserPermissions.update(
          {
            whatsappNo: whatsappNo,
          },
          {
            where: {
              userId: req.userChildId || req.userId,
            },
          },
        );
      }
    } else {
      await CompanyInformation.update(
        {
          name: req.body.name,
          whatsappNo: req.body.whatsappNo,
          address: req.body.address,
          email: req.body.email,
          timeZone: req.body.timeZone,
          slogan: req.body.slogan,
        },
        {
          where: {
            userId: req.userId,
          },
        },
      );
    }

    return res.json({
      success: true,
      message: "Data berhasil di ubah",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const updateVendor = async (req, res) => {
  try {
    const {
      name,
      whatsappNo,
      address,
      email,
      timeZone,
    } = req.body;
    await CompanyInformation.build({
      name,
      email,
      whatsappNo,
      address,
    }).validate();

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });
    let vendorCode = generateCodeCustomer(5);
    if (!getCompany) {
      await CompanyInformation.create({
        vendorCode,
        name: name,
        whatsappNo: whatsappNo,
        email: email,
        address: address,
        timeZone: timeZone,
        slogan: req.body.slogan,
        userId: req.userId,
      });
    } else {
      await CompanyInformation.update(
        {
          name: name,
          whatsappNo: whatsappNo,
          email: email,
          address: address,
          timeZone: timeZone,
          slogan: req.body.slogan,
        },
        {
          where: {
            userId: req.userId,
          },
        },
      );
    }

    const getBilling = await VendorBilling.findOne({
      where: {
        userId: req.userId,
      },
      raw: true,
      nest: true,
    });
    if (!getBilling) {
      await VendorBilling.create({
        billingDate: "15",
        billingTime: "12:30",
        isActive: false,
        billingDate: null,
        messageWhatsapp: `Halo [nama_pelanggan],

Kami ingin mengingatkan bahwa tagihan internet Anda untuk bulan ini sudah tersedia. Berikut rincian tagihan Anda:

📅 Tanggal Tagihan: [tanggal_tagihan]
💻 Kode Pelanggan: [id_pelanggan]
💵 Jumlah Tagihan: [jumlah_tagihan]

Mohon lakukan pembayaran sebelum [expired_date] agar layanan internet Anda tetap aktif. Anda dapat melakukan pembayaran melalui link berikut:

💳 Link Pembayaran: [payment_link]

Jika Anda telah melakukan pembayaran, abaikan pesan ini. Jika ada pertanyaan, jangan ragu untuk menghubungi kami melalui kontak berikut: [contact].

Terima kasih telah menggunakan layanan internet kami! 🙏

Salam hangat,
*${name}*`,
        messageEmail: `<div style="font-family: Arial, sans-serif;">
                <h3 style="margin: 0px; font-size: 24px; color: #007bff; text-align: center; background-color: #ffffff;">Tagihan Pembayaran</h3>
                <p style="text-align: center; line-height: 1;"><span style="color: #333333; background-color: #ffffff; font-size: 10pt;">Layanan Internet ${name}</span></p>
                <p style="line-height: 1; text-align: left;"><span style="background-color: #ffffff; color: #333333;">Kepada Yth, </span><strong>[nama_pelanggan]</strong></p>
                <p style="margin: 0px 0px 10px; color: #333333; background-color: #ffffff;">Kami ingin mengingatkan Anda bahwa tagihan pembayaran untuk layanan internet Anda telah tersedia. Berikut adalah detail tagihan untuk bulan ini:</p>
                <ul style="list-style-type: none; padding: 0; font-size: 14px;">
                <li style="line-height: 1.5;"><strong>Nama Pelanggan:</strong> [nama_pelanggan]</li>
                <li style="line-height: 1.5;"><strong>ID Pelanggan:</strong> [id_pelanggan]</li>
                <li style="line-height: 1.5;"><strong>Jumlah Tagihan:</strong> [jumlah_tagihan]</li>
                <li style="line-height: 1.5;"><strong>Batas Pembayaran:</strong> [expired_date]</li>
                </ul>
                <p style="font-size: 14px;">Pembayaran dapat dilakukan melalui link di bawah ini</p>
                <a href="[payment_link]">Bayar Sekarang</a>
                <p style="font-size: 14px;">Jika Anda sudah melakukan pembayaran, abaikan pesan ini.</p>
                <p style="font-size: 14px;">Terima kasih atas kepercayaan Anda menggunakan layanan kami.</p>
                <p style="font-size: 14px;">Salam hangat,<br /><strong>${name}</strong><br /><em>[contact]</em></p>
                </div>`,
        isEmail: false,
        autoSuspend: false,
        messageWhatsappIsolir: `Halo [nama_pelanggan],

Kami ingin menginformasikan bahwa layanan internet Anda telah diisolir karena belum adanya pembayaran tagihan. berikut adalah rincian tagihan anda:

📅 Periode Tagihan: [tanggal_tagihan]
💻 ID Pelanggan: [id_pelanggan]
💵 Jumlah Tagihan: [jumlah_tagihan]

Pembayaran dapat dilakukan melalui link di bawah ini:

💳 Link Pembayaran: [payment_link]

Jika Anda telah melakukan pembayaran, abaikan pesan ini. Jika ada pertanyaan, jangan ragu untuk menghubungi kami melalui kontak berikut: [contact].

Terima kasih telah menggunakan layanan internet kami! 🙏

Salam hangat,
*${name}*`,
        numberOfDaySuspend: 1,
        isWhatsapp: false,
        messageWhatsappDueDate:
`Halo [nama_pelanggan],

Kami ingin mengingatkan bahwa hari ini adalah batas akhir (jatuh tempo) pembayaran tagihan internet Anda. Berikut rincian tagihan Anda:

📅 Tanggal Jatuh Tempo: [expired_date]
💻 Kode Pelanggan: [id_pelanggan]
💵 Jumlah Tagihan: [jumlah_tagihan]

Agar layanan internet tetap dapat dinikmati tanpa kendala, mohon segera selesaikan pembayaran sebelum pukul 23:59 WIB. Anda dapat membayar melalui link di bawah ini:

💳 Link Pembayaran: [payment_link]

Jika Anda telah melakukan pembayaran, silakan abaikan pesan ini. Untuk bantuan lebih lanjut, hubungi kami di: [contact].

Terima kasih atas perhatiannya! 🙏

Salam hangat,
*${name}*`,
        userId: req.userId,
      });
    }

    let redirect = "register_step_two";
    const getVendorSubscrib = await VendorSubscription.findOne({
      where: {
        userId: req.userId,
      },
    });

    if (getVendorSubscrib) {
      redirect = "vendor_dashboard";
    }

    return res.json({
      success: true,
      redirect: redirect,
      message: "Data berhasil di ubah",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const updateVendorLogo = async (req, res) => {
  try {
    const cekImage = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
      raw: true,
      nest: true,
    });
    // return res.json(cekImage)
    if (cekImage && cekImage.vendorLogo) {
      await deleteFromGallery(cekImage.vendorLogo);
    }
    const vendorLogo = req.files.vendorLogo;
    const uploads = await uploadToGallery(
      vendorLogo.tempFilePath,
      vendorLogo.name,
      vendorLogo.mimetype,
    );
    if (uploads.success) {
      await CompanyInformation.update(
        {
          vendorLogo: uploads.url,
        },
        {
          where: {
            id: cekImage.id,
          },
        },
      );
      return res.json(uploads);
    } else {
      return res.json({
        success: false,
        message: "gagal",
      });
    }
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updateLayoutSettings = async (req, res) => {
  try {
    const { layoutSettings } = req.body;

    await CompanyInformation.update(
      {
        layoutSettings:
          typeof layoutSettings === "string"
            ? layoutSettings
            : JSON.stringify(layoutSettings),
      },
      {
        where: {
          userId: req.userId,
        },
      },
    );

    return res.json({
      success: true,
      message: "Pengaturan tampilan berhasil diperbarui",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getRegisterFormConfig = async (req, res) => {
  try {
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ['registerFormConfig', 'vendorCode', 'name', 'vendorLogo', 'bannerImage'],
    });

    const defaultConfig = {
      enabled: false,
      fields: {
        name: { enabled: true, required: true, label: 'Nama Lengkap' },
        whatsappNo: { enabled: true, required: true, label: 'No. WhatsApp' },
        email: { enabled: true, required: false, label: 'Email' },
        address: { enabled: true, required: true, label: 'Alamat Lengkap' },
        vendorPackage: { enabled: true, required: true, label: 'Paket Internet' },
        vendorRegion: { enabled: true, required: false, label: 'Wilayah' },
        notes: { enabled: true, required: false, label: 'Catatan' },
        installationDate: { enabled: false, required: false, label: 'Tanggal Install' }
      },
      settings: {
        showCompanyLogo: true,
        showCompanyBanner: true,
        requireWhatsappVerification: false,
        notifyAdminWhatsapp: true,
        autoCreateMember: false,
        defaultMemberType: 'hotspot',
        useRadius: false
      }
    };

    let config = defaultConfig;
    if (company?.registerFormConfig) {
      try {
        config = { ...defaultConfig, ...JSON.parse(company.registerFormConfig) };
      } catch (e) {
        console.log('Error parsing registerFormConfig:', e);
      }
    }

    return res.json({
      success: true,
      data: {
        ...config,
        vendorCode: company?.vendorCode,
        companyName: company?.name,
        companyLogo: company?.vendorLogo,
        companyBanner: company?.bannerImage
      }
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updateRegisterFormConfig = async (req, res) => {
  try {
    const { registerFormConfig } = req.body;

    await CompanyInformation.update(
      {
        registerFormConfig:
          typeof registerFormConfig === "string"
            ? registerFormConfig
            : JSON.stringify(registerFormConfig),
      },
      {
        where: {
          userId: req.userId,
        },
      },
    );

    // Auto-register "pendaftaran" template if vendor uses official WABA device
    try {
      const parsedConfig = typeof registerFormConfig === "string"
        ? JSON.parse(registerFormConfig)
        : registerFormConfig;
      const whatsappDeviceId = parsedConfig?.settings?.whatsappDeviceId;

      if (whatsappDeviceId) {
        const WhatsappModule = (await import("../../models/WhatsappModule.js")).default;
        const device = await WhatsappModule.findByPk(whatsappDeviceId);

        if (device && device.deviceType === "waba_official") {
          const { default: WhatsappClient } = await import("../../helper/WhatsapClient.js");
          const result = await WhatsappClient.registerUniversalTemplates(whatsappDeviceId);
          if (!result.success) {
            console.log("[RegisterFormConfig] Template registration warning:", result.message);
          }
        }
      }
    } catch (templateErr) {
      console.log("[RegisterFormConfig] Template registration error:", templateErr);
    }

    return res.json({
      success: true,
      message: "Pengaturan form pendaftaran berhasil diperbarui",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};
