import VendorAppSetting from "../../models/VendorAppSetting.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import {
  uploadFileFireBase,
  deleteFileFromFirebase,
} from "../../config/FireBaseStorage.js";
import * as Sentry from "@sentry/node";

export const getAppSetting = async (req, res) => {
  try {
    const companyInfo = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    if (!companyInfo) {
      return res.status(404).json({
        success: false,
        message: "Informasi perusahaan tidak ditemukan",
      });
    }

    let appSetting = await VendorAppSetting.findOne({
      where: { companyInformationId: companyInfo.id },
    });

    // Fallback logic jika data belum ada
    const data = {
      appName: appSetting?.appName || companyInfo?.name || "Wiku ID",
      appLogo: appSetting?.appLogo || companyInfo?.vendorLogo || null,
      pwaShortName:
        appSetting?.pwaShortName ||
        (companyInfo?.name ? companyInfo.name.substring(0, 12) : "Wiku"),
      androidApkUrl: appSetting?.androidApkUrl || null,
      id: appSetting?.id || null,
    };

    return res.json({
      success: true,
      data: data,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updateAppSetting = async (req, res) => {
  try {
    const { appName, pwaShortName, androidApkUrl } = req.body;

    const companyInfo = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    if (!companyInfo) {
      return res.status(404).json({
        success: false,
        message: "Informasi perusahaan tidak ditemukan",
      });
    }

    let appSetting = await VendorAppSetting.findOne({
      where: { companyInformationId: companyInfo.id },
    });

    if (!appSetting) {
      appSetting = await VendorAppSetting.create({
        companyInformationId: companyInfo.id,
        appName,
        pwaShortName,
        androidApkUrl,
      });
    } else {
      await appSetting.update({
        appName,
        pwaShortName,
        androidApkUrl,
      });
    }

    return res.json({
      success: true,
      message: "Pengaturan aplikasi berhasil diperbarui",
      data: appSetting,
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

export const uploadAppLogo = async (req, res) => {
  try {
    if (!req.files || !req.files.appLogo) {
      return res.status(400).json({
        success: false,
        message: "Tidak ada file yang diunggah",
      });
    }

    const companyInfo = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    if (!companyInfo) {
      return res.status(404).json({
        success: false,
        message: "Informasi perusahaan tidak ditemukan",
      });
    }

    let appSetting = await VendorAppSetting.findOne({
      where: { companyInformationId: companyInfo.id },
    });

    if (appSetting && appSetting.appLogo) {
      try {
        // Hapus logo lama dari Firebase jika ada
        const oldLogoUrl = appSetting.appLogo;
        if (oldLogoUrl.includes("storage.googleapis.com")) {
          const parts = oldLogoUrl.split("/");
          const filenameWithQuery = parts[parts.length - 1];
          const filename = filenameWithQuery.split("?")[0];
          await deleteFileFromFirebase(`app_branding/${filename}`);
        }
      } catch (e) {
        console.warn("Gagal menghapus logo lama:", e);
      }
    }

    const appLogo = req.files.appLogo;
    const extension = appLogo.mimetype.split("/")[1] || "png";
    const fileName = `app_branding/logo-${companyInfo.id}-${new Date().getTime()}.${extension}`;

    const upload = await uploadFileFireBase(appLogo.tempFilePath, fileName);

    if (upload.success) {
      if (appSetting) {
        await appSetting.update({ appLogo: upload.url });
      } else {
        await VendorAppSetting.create({
          companyInformationId: companyInfo.id,
          appLogo: upload.url,
        });
      }
      return res.json({
        success: true,
        url: upload.url,
        message: "Logo aplikasi berhasil diperbarui",
      });
    } else {
      return res.status(500).json(upload);
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};
