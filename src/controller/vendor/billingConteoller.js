import * as Sentry from "@sentry/node";
import VendorBilling from "../../models/VendorBilling.js";
import VendorSmtp from "../../models/VendorSmtp.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import ApicoTemplateService from "../../helper/ApicoTemplateService.js";
import WikuOfficialTemplateService from "../../helper/WikuOfficialTemplateService.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Member from "../../models/Member.js";
import Vendor from "../../models/Vendor.js";
import { Op } from "sequelize";

const generateSequentialUniqueCodes = async (userId) => {
  const companyInfo = await CompanyInformation.findOne({
    where: { userId },
    attributes: ["id"],
    raw: true,
  });

  if (!companyInfo?.id) return;

  const vendors = await Vendor.findAll({
    where: { companyInformationId: companyInfo.id },
    attributes: ["id"],
    raw: true,
  });

  if (vendors.length === 0) return;

  const vendorIds = vendors.map((v) => v.id);

  const membersWithoutCode = await Member.findAll({
    where: {
      vendorId: { [Op.in]: vendorIds },
      uniqueCodes: { [Op.or]: [{ [Op.eq]: null }, { [Op.eq]: 0 }] },
    },
    order: [["id", "ASC"]],
  });

  if (membersWithoutCode.length === 0) return;

  const maxCodeRow = await Member.findOne({
    where: {
      vendorId: { [Op.in]: vendorIds },
      uniqueCodes: { [Op.not]: null },
    },
    order: [["uniqueCodes", "DESC"]],
    attributes: ["uniqueCodes"],
    raw: true,
  });

  let nextNum = maxCodeRow?.uniqueCodes ? parseInt(maxCodeRow.uniqueCodes) + 1 : 1;

  for (const member of membersWithoutCode) {
    await member.update({ uniqueCodes: nextNum });
    nextNum++;
  }
};

export const billingList = async (req, res) => {
  try {
    let billing = await VendorBilling.findOne({
      where: {
        userId: req.userId,
      },
      attributes: [
        "autoSuspend",
        "billingDate",
        "billingTime",
        "type",
        "isActive",
        "isEmail",
        "isWhatsapp",
        "messageEmail",
        "messageWhatsapp",
        "numberOfDaySuspend",
        "vendorSmtpId",
        "whatsappModuleId",
        "messageWhatsappIsolir",
        "messageWhatsappDueDate",
        "isUniqueCode",
        "uniqueCodeMode",
        "fixedUniqueCode",
        "isWhatsappSuccess",
        "messageWhatsappSuccess",
        "invoiceFooter",
        "invoiceNote",
        "invoiceTitle",
        "successMessage",
        "invoiceConfig",
        "tplBilling",
        "tplDueDate",
        "tplIsolir",
        "tplSuccess",
      ],
    });

    const whatsAppDevice = await WhatsappModule.findOne({
      where: {
        userId: req.userId,
      },
    });

    const vendorSmtps = await VendorSmtp.findOne({
      where: {
        userId: req.userId,
      },
    });

    if (billing) {
      if (whatsAppDevice) {
        billing.dataValues["vendorWhatsapp"] = true;
      } else {
        billing.dataValues["vendorWhatsapp"] = false;
      }
    }

    return res.json({
      success: true,
      data: billing,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const createBilling = async (req, res) => {
  try {
    req.body["vendorId"] = req.vendorId;
    const cekBilling = await VendorBilling.findOne({
      where: {
        vendorId: req.vendorId,
      },
    });

    if (cekBilling) {
      return res.status(400).json({
        success: false,
        message: `Forbidden`,
      });
    }

    await VendorBilling.create(req.body);

    return res.status(201).json({
      success: true,
      message: "Konfigurasi penagihan berhasil di buat",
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

export const updateBilling = async (req, res) => {
  let validateData = [];
  try {
    const {
      isActive,
      billingDate,
      type,
      messageWhatsapp,
      messageEmail,
      isEmail,
      autoSuspend,
      numberOfDaySuspend,
      isWhatsapp,
      vendorSmtpId,
      whatsappModuleId,
      messageWhatsappIsolir,
      messageWhatsappDueDate,
      isUniqueCode,
      uniqueCodeMode,
      fixedUniqueCode,
      isWhatsappSuccess,
      messageWhatsappSuccess,
      invoiceFooter,
      invoiceNote,
      invoiceTitle,
      successMessage,
      invoiceConfig,
      billingTime,
      pushNotification,
      tplBilling,
      tplDueDate,
      tplIsolir,
      tplSuccess,
    } = req.body;
    if (!billingTime && isActive) {
      validateData.push({
        path: "billingTime",
        message: "Jam Penagihan wajib di isi",
      });
    }

    await VendorBilling.build({
      isActive,
      billingDate,
      type,
      messageWhatsapp,
      messageEmail,
      isEmail,
      autoSuspend,
      numberOfDaySuspend,
      isWhatsapp,
      vendorSmtpId,
      whatsappModuleId,
      messageWhatsappIsolir,
      messageWhatsappDueDate,
      isUniqueCode,
      uniqueCodeMode,
      fixedUniqueCode,
      isWhatsappSuccess,
      messageWhatsappSuccess,
      invoiceFooter,
      invoiceNote,
      invoiceTitle,
      successMessage,
      invoiceConfig,
      billingTime,
      pushNotification,
    }).validate();
    // return res.json(req.body)
    if (validateData.length > 0) {
      return res.json({
        success: false,
        message: "SequelizeValidationError",
        error: validateData,
      });
    }

    // Store variable orders in invoiceConfig for later use by sendBillingMessage
    const varFields = [
      { field: "messageWhatsapp", key: "varBilling" },
      { field: "messageWhatsappDueDate", key: "varDueDate" },
      { field: "messageWhatsappIsolir", key: "varIsolir" },
      { field: "messageWhatsappSuccess", key: "varSuccess" },
    ];
    let configObj = {};
    try { configObj = typeof invoiceConfig === "string" ? JSON.parse(invoiceConfig) : (invoiceConfig || {}); } catch (_) {}
    for (const { field, key } of varFields) {
      const content = req.body[field];
      if (content) {
        const matches = content.match(/\[([^\]]+)\]/g);
        const vars = [];
        const seen = new Set();
        if (matches) {
          for (const m of matches) {
            const v = m.slice(1, -1).trim().toLowerCase();
            if (!seen.has(v)) { seen.add(v); vars.push(v); }
          }
        }
        configObj[key] = vars;
      }
    }
    const invoiceConfigWithVars = JSON.stringify(configObj);

    // Ambil data LAMA sebelum update untuk perbandingan nama template
    const existingBillingBeforeUpdate = await VendorBilling.findOne({ where: { userId: req.userId } });

    const billingFields = {
      isActive,
      billingDate,
      type,
      messageWhatsapp,
      messageEmail,
      isEmail,
      autoSuspend,
      numberOfDaySuspend,
      isWhatsapp,
      vendorSmtpId,
      whatsappModuleId,
      messageWhatsappIsolir,
      messageWhatsappDueDate,
      isUniqueCode,
      uniqueCodeMode,
      fixedUniqueCode,
      isWhatsappSuccess,
      messageWhatsappSuccess,
      invoiceFooter,
      invoiceNote,
      invoiceTitle,
      successMessage,
      invoiceConfig: invoiceConfigWithVars,
      billingTime,
      pushNotification,
      tplBilling,
      tplDueDate,
      tplIsolir,
      tplSuccess,
    };

    if (existingBillingBeforeUpdate) {
      await existingBillingBeforeUpdate.update(billingFields);
    } else {
      await VendorBilling.create(
        { userId: req.userId, ...billingFields },
        { validate: false },
      );
    }

    // Generate kode unik berurutan untuk member yang belum punya kode
    // (dijalankan sebelum registrasi template agar selalu terpanggil)
    if (isUniqueCode && uniqueCodeMode === "fixed") {
      await generateSequentialUniqueCodes(req.userId).catch((err) =>
        console.error("[Billing] Failed to generate sequential unique codes:", err),
      );
    }

    // Auto-register universal templates on Meta if device is official
    // or create billing template on api.co.id if device is apico
    let templateResult = null;
    if (isWhatsapp && whatsappModuleId) {
      const device = await WhatsappModule.findByPk(whatsappModuleId);
      if (device && device.deviceType === "apico") {
        // Validasi: bandingkan isi template Apico dengan isi DB
        const existingBilling = await VendorBilling.findOne({ where: { userId: device.userId } });
        const { names: existingNames, templates: apicoTemplates } = await ApicoTemplateService.checkExistingTemplates(device.id);
        const code = ((await CompanyInformation.findOne({ where: { userId: device.userId } }))?.vendorCode || "").toLowerCase().replace(/[^a-z0-9_]/g, "_");
        const mismatched = [];
        const fieldTypes = [
          { field: "messageWhatsapp", tplField: "tplBilling" },
          { field: "messageWhatsappDueDate", tplField: "tplDueDate" },
          { field: "messageWhatsappIsolir", tplField: "tplIsolir" },
          { field: "messageWhatsappSuccess", tplField: "tplSuccess" },
        ];
        for (const { field, tplField } of fieldTypes) {
          const oldName = existingBillingBeforeUpdate?.[tplField]; // nama LAMA sebelum update
          const newName = req.body[tplField]; // nama BARU dari frontend
          console.log(`[Billing Debug] ${tplField}:`);
          console.log(`  oldName: "${oldName}" (type: ${typeof oldName})`);
          console.log(`  newName: "${newName}" (type: ${typeof newName})`);
          console.log(`  oldName truthy: ${!!oldName}`);
          console.log(`  newName truthy: ${!!newName}`);
          console.log(`  oldName !== newName: ${oldName !== newName}`);
          
          // Jika user ganti nama template, skip mismatch check - biarkan buat template baru
          if (newName && oldName && newName !== oldName) {
            console.log(`  ✓ Skip mismatch check - name changed from "${oldName}" to "${newName}"`);
            continue;
          }
          console.log(`  ✗ Not skipping - will check mismatch`);
          
          // Hanya cek default fallback name jika user BELUM set custom name
          const defaultName = `${field === "messageWhatsapp" ? "billing" : field === "messageWhatsappDueDate" ? "due_date" : field === "messageWhatsappIsolir" ? "isolir" : "success"}_${code}`;
          const namesToCheck = [];
          
          if (oldName) {
            // User sudah set custom name, hanya cek custom name
            namesToCheck.push(oldName);
          } else if (code) {
            // User belum set custom name, cek default fallback
            namesToCheck.push(defaultName);
          }
          
          console.log(`  namesToCheck:`, namesToCheck);
          
          const apicoTpl = apicoTemplates.find(t => namesToCheck.includes(t.template_name) && t.status !== "REJECTED");
          console.log(`  apicoTpl found:`, apicoTpl ? apicoTpl.template_name : 'none');
          
          if (apicoTpl) {
            const dbMsg = existingBillingBeforeUpdate ? existingBillingBeforeUpdate[field] : req.body[field] || "";
            const match = ApicoTemplateService.compareWithApico(apicoTpl.content || "", dbMsg);
            console.log(`  match: ${match}`);
            if (!match) mismatched.push(apicoTpl.template_name);
          }
        }
        if (mismatched.length > 0) {
          return res.status(200).json({
            success: false,
            message: `Template ${mismatched.join(", ")} di Api.co.id tidak sesuai dengan isi database. Hapus template tersebut dari dashboard Api.co.id, lalu simpan kembali.`,
          });
        }
        templateResult = await ApicoTemplateService.registerAllTemplates(whatsappModuleId, {
          messageWhatsapp,
          messageWhatsappDueDate,
          messageWhatsappIsolir,
          messageWhatsappSuccess,
        }, {
          tplBilling,
          tplDueDate,
          tplIsolir,
          tplSuccess,
        });
        if (!templateResult.success) {
          console.log("[Billing] Apico template registration failed:", templateResult.message, templateResult.detail);
          return res.status(200).json({
            success: true,
            message: "Konfigurasi penagihan disimpan, namun pendaftaran template api.co.id gagal",
            templateWarning: true,
            templateMessage: templateResult.message,
            templateDetail: templateResult.detail,
          });
        }
        if (templateResult.warning) {
          return res.status(200).json({
            success: true,
            message: templateResult.message,
            templateWarning: true,
            templateMessage: templateResult.message,
          });
        }
      } else if (device && device.deviceType === "official") {
        templateResult = await WikuOfficialTemplateService.registerAllTemplates(whatsappModuleId, {
          messageWhatsapp,
          messageWhatsappDueDate,
          messageWhatsappIsolir,
          messageWhatsappSuccess,
        }, {
          tplBilling,
          tplDueDate,
          tplIsolir,
          tplSuccess,
        });
        if (!templateResult.success) {
          return res.status(200).json({
            success: true,
            message: "Konfigurasi penagihan disimpan, namun pendaftaran template Meta gagal",
            templateWarning: true,
            templateMessage: templateResult.message,
          });
        }
        if (templateResult.warning) {
          return res.status(200).json({
            success: true,
            message: templateResult.message,
            templateWarning: true,
            templateMessage: templateResult.message,
          });
        }
      } else if (device && device.deviceType === "wiku_official") {
        templateResult = await WikuOfficialTemplateService.registerAllTemplates(whatsappModuleId, {
          messageWhatsapp,
          messageWhatsappDueDate,
          messageWhatsappIsolir,
          messageWhatsappSuccess,
        }, {
          tplBilling,
          tplDueDate,
          tplIsolir,
          tplSuccess,
        });
        if (!templateResult.success) {
          return res.status(200).json({
            success: true,
            message: "Konfigurasi penagihan disimpan, namun pendaftaran template Meta gagal",
            templateWarning: true,
            templateMessage: templateResult.message,
          });
        }
        if (templateResult.warning) {
          return res.status(200).json({
            success: true,
            message: templateResult.message,
            templateWarning: true,
            templateMessage: templateResult.message,
          });
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: "Konfigurasi penagihan di ubah",
      templateResult,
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
        error: [
          ...error.errors.map((item) => {
            return {
              message: item.message,
              path: item.path,
            };
          }),
          ...validateData,
        ],
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const deleteBilling = async (req, res) => {
  const id = req.params.id;
  try {
    await VendorBilling.destroy({
      where: {
        id: id,
      },
    });
    return res.status(200).json({
      success: true,
      message: "Billing berhasil di hapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

