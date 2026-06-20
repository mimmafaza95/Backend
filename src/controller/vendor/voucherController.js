import * as Sentry from "@sentry/node";
import VendorVoucher from "../../models/VendorVoucher.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import Vendor from "../../models/Vendor.js";
import { Op, Sequelize } from "sequelize";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { RouterOSAPI } from "node-routeros";
import { decryptData, formatUptime } from "../../helper/HelperAll.js";
import WhatsappClient from "../../helper/WhatsapClient.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import Package from "../../models/Package.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import { transporter } from "../../config/Mailer.js";
import { uploadToGallery, deleteFromGallery } from "../../helper/GalleryHelper.js";
import VendorVoucherComment from "../../models/VendorVoucherComment.js";
import VoucherGenerator from "../../models/VoucherGenerator.js";
import AccountList from "../../models/AccountList.js";
import MappingProfile from "../../models/MappingProfile.js";
import VendorPackage from "../../models/VendorPackage.js";

export const voucherList = async (req, res) => {
  try {
    const {
      page = 1,
      pageSize = 10,
      search = null,
      isolir = "false",
      field = null,
      mikrotikId = null,
    } = req.query;

    let whereVendor = {
      model: Vendor,
      include: {
        model: VendorMikrotik,
        attributes: ["id", "name", "model"],
      },
      where: {
        userId: req.userId,
      },
    };

    if (mikrotikId) {
      whereVendor["where"]["vendorMikrotikId"] = mikrotikId;
    }

    let whereCondition = {
      where: {},
      include: whereVendor,
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    };

    if (field) {
      whereCondition["attributes"] = field.split(",");
    }

    if (search) {
      whereCondition["where"] = {
        [Op.or]: {
          name: {
            [Op.like]: `%${search}%`,
          },
          duration: {
            [Op.like]: `%${search}%`,
          },
          profile: {
            [Op.like]: `%${search}%`,
          },
          price: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    const data = await VendorVoucher.findAndCountAll(whereCondition);

    return res.json({
      success: true,
      data: data,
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

export const voucherCreate = async (req, res) => {
  const {
    name,
    isUsername,
    isPassword,
    price,
    profile,
    description,
    prefix,
    voucherLength,
    combination,
    serverProfile,
    mikrotikId,
    limitUptime,
  } = req.body;
  let validate = [];
  try {
    // return res.json(serverProfile)
    if (!isUsername && !isPassword) {
      validate.push({
        path: "isUsername",
        message: "Mohon di pilih salah satu",
      });
    }

    if (!mikrotikId) {
      validate.push({
        path: "vendorMikrotik",
        message: "Pemilihan server wajib di isi",
      });
    }

    await VendorVoucher.build({
      name,
      isUsername,
      isPassword,
      price,
      profile: profile.name,
      description,
      combination,
    }).validate();
    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: mikrotikId,
      },
    });

    if (validate.length > 0) {
      return res.json({
        success: false,
        message: "SequelizeValidationError",
        error: validate,
      });
    }

    let bodyForm = {
      name,
      isUsername,
      isPassword,
      price,
      prefix,
      voucherLength: Number(voucherLength),
      serverProfile: serverProfile == "All" ? null : serverProfile,
      combination,
      status: 0,
      profile: profile["name"] ?? "",
      description,
      limitUptime,
      duration: convertTimeString(profile["session-timeout"] ?? ""),
      vendorId: getVendor.id,
    };

    await VendorVoucher.create(bodyForm);
    return res.json({
      success: true,
      message: "Voucher berhasil di buat",
    });
  } catch (error) {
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
          ...validate,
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

export const voucherUpdate = async (req, res) => {
  const {
    name,
    isUsername,
    isPassword,
    price,
    profile,
    description,
    prefix,
    voucherLength,
    combination,
    serverProfile,
    limitUptime,
  } = req.body;
  const voucherId = req.params.id;
  let validate = [];
  try {
    if (!isUsername && !isPassword) {
      validate.push({
        path: "isUsername",
        message: "Mohon di pilih salah satu",
      });
    }
    await VendorVoucher.build({
      name,
      isUsername,
      isPassword,
      price,
      profile: profile.name,
      description,
    }).validate();

    if (validate.length > 0) {
      return res.json({
        success: false,
        message: "SequelizeValidationError",
        error: validate,
      });
    }
    let bodyForm = {
      name,
      isUsername,
      isPassword,
      price,
      status: 0,
      combination,
      serverProfile: serverProfile == "All" ? null : serverProfile,
      prefix,
      voucherLength,
      profile: profile["name"] ?? "",
      description,
      limitUptime,
      duration: convertTimeString(profile["session-timeout"] ?? ""),
      vendorId: req.vendorId,
    };
    await VendorVoucher.update(bodyForm, {
      where: {
        id: voucherId,
      },
    });
    return res.json({
      success: true,
      message: "Voucher berhasil di ubah",
    });
  } catch (error) {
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
          ...validate,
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

export const voucherDelete = async (req, res) => {
  const voucherId = req.params.id;
  try {
    await VendorVoucher.destroy({
      where: {
        id: voucherId,
      },
    });
    return res.json({
      success: true,
      message: "Voucher berhasil di hapus",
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

function convertTimeString(input) {
  // Ambil bagian angka dan huruf
  const number = parseInt(input, 10);
  const unit = input.replace(/[0-9]/g, "");

  // Tentukan konversi berdasarkan huruf satuan
  let result = "";
  switch (unit) {
    case "d":
      result = `${number} hari`;
      break;
    case "h":
      result = `${number} jam`;
      break;
    case "m":
      result = `${number} menit`;
      break;
    default:
      result = input; // Jika format tidak dikenali, kembalikan input asli
  }

  return result;
}

export const historyTransaction = async (req, res) => {
  const {
    search = "",
    page = 1,
    pageSize = 10,
    sortKey = "createdAt",
    sortOrder = "DESC",
    status = "",
    paymentType = null,
  } = req.query;
  try {
    let whereCondition = {
      paymentType: "purchase_voucher",
    };

    if (search) {
      whereCondition = {
        [Op.or]: {
          invoiceId: {
            [Op.like]: `%${search}%`,
          },
          title: {
            [Op.like]: `%${search}%`,
          },
          paymentMethod: {
            [Op.like]: `%${search}%`,
          },
          amount: {
            [Op.like]: `%${search}%`,
          },
          payload: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    if (status && status != "Semua") {
      whereCondition["status"] = status;
    }

    if (paymentType) {
      whereCondition["paymentType"] = paymentType;
    }

    let whereVendor = {
      userId: req.userId,
    };

    if (req.query.mikrotikId) {
      whereVendor["vendorMikrotikId"] = req.query.mikrotikId;
    }

    let history = await HistoryPayment.findAndCountAll({
      where: whereCondition,
      include: {
        model: Vendor,
        where: whereVendor,
        attributes: [],
      },
      order: [[sortKey, sortOrder]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    for (let i = 0; i < history.rows.length; i++) {
      const datVoucher = JSON.parse(history.rows[i].dataValues.payload);
      if (datVoucher?.voucherId && datVoucher?.username) {
        const getVoucher = await VendorVoucher.findOne({
          where: {
            id: datVoucher.voucherId,
          },
          raw: true,
          nest: true,
        });
        history.rows[i].dataValues["voucher"] = getVoucher;
      }
    }

    return res.json({
      success: true,
      data: history,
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

export const detailInvoice = async (req, res) => {
  const { invoiceId } = req.params;
  try {
    let allWhere = {
      where: {
        invoiceId: invoiceId,
      },
    };

    let detailTrans = await HistoryPayment.findOne(allWhere);
    const datVoucher = JSON.parse(detailTrans.payload);
    const getVoucher = await VendorVoucher.findOne({
      where: {
        id: datVoucher.voucherId,
      },
      raw: true,
      nest: true,
    });
    detailTrans.dataValues["voucher"] = getVoucher;
    return res.json({
      success: true,
      data: detailTrans,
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

export const sendVoucher = async (req, res) => {
  try {
    const invoiceId = req.params.id;
    const getPaymentList = await HistoryPayment.findByPk(invoiceId);
    // return res.json(getPaymentList)
    if (getPaymentList.vendorId) {
      const vendor = await Vendor.findByPk(getPaymentList.vendorId);
      let whatsappDeviceToken = process.env.ACCESS_TOKEN_WA;
      if (vendor.whatsappModuleId) {
        const getWhatsappModule = await WhatsappModule.findByPk(vendor.whatsappModuleId);
        if (getWhatsappModule?.token) {
          // Hanya override dengan device vendor jika bukan tipe wiku (Baileys tidak stabil)
          if (getWhatsappModule.deviceType !== 'wiku') {
            whatsappDeviceToken = getWhatsappModule.token;
          }
        }
      }
      if (vendor.vendorMikrotikId) {
        const getMikrotikConfig = await VendorMikrotik.findOne({
          where: {
            id: vendor.vendorMikrotikId,
          },
          raw: true,
          nest: true,
        });

        let dataUsers = JSON.parse(getPaymentList.payload);
        // return res.json(dataUsers)
        const voucher = await VendorVoucher.findOne({
          where: {
            id: dataUsers.voucherId,
          },
        });

        const getSubs = await VendorSubscription.findOne({
          where: {
            userId: vendor.userId,
          },
          include: {
            model: Package,
          },
          raw: true,
          nest: true,
        });

        if (getMikrotikConfig && voucher) {
          if (!dataUsers.username) {
            const username = generateVoucherReseller(
              voucher.voucherLength,
              voucher.combination,
              voucher.prefix,
            );
            const password = generateVoucherReseller(
              voucher.voucherLength,
              voucher.combination,
              voucher.prefix,
            );

            const clientMikrotik = new RouterOSAPI({
              host: decryptData(getMikrotikConfig.host),
              port: decryptData(getMikrotikConfig.port),
              user: decryptData(getMikrotikConfig.username),
              password: decryptData(getMikrotikConfig.password),
              logging: true,
            });

            await clientMikrotik.connect();
            let parameterMkt = [`=profile=${voucher.profile}`];

            if (voucher.isUsername) {
              dataUsers["username"] = username;
              parameterMkt.push(`=name=${username}`);
            }

            if (voucher.isPassword) {
              dataUsers["password"] = password;
              parameterMkt.push(`=password=${password}`);
            } else {
              parameterMkt.push(`=password=${username}`);
            }

            if (voucher.limitUptime) {
              const uptimeFormatted = formatUptime(voucher.limitUptime);
              parameterMkt.push(`=limit-uptime=${uptimeFormatted}`);
            }

            await clientMikrotik.write("/ip/hotspot/user/add", parameterMkt);
            await clientMikrotik.close();

            await HistoryPayment.update(
              {
                payload: JSON.stringify(dataUsers),
              },
              {
                where: {
                  id: getPaymentList.id,
                },
              },
            );
          }

          let messageWa = `Halo ${dataUsers?.["name"] ?? ""},

Terima kasih telah membeli voucher WiFi di *${
            vendor?.["name"] ?? ""
          }*. Berikut detail transaksi Anda:

ID Pesanan: ${getPaymentList.invoiceId}
Harga: ${new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
          }).format(getPaymentList.amount)}
Tanggal : ${new Intl.DateTimeFormat("id-ID", {
            day: "numeric",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }).format(getPaymentList.updatedAt)}
Voucher: ${voucher.name}

${
  voucher.isUsername && voucher.isPassword
    ? "Username :  " + "*" + (dataUsers.username || "") + "*"
    : "Kode Voucher :  " + "*" + (dataUsers.username || "") + "*"
}
${voucher.isPassword ? "Password :  " + "*" + (dataUsers.password || "") + "*" : ""}

Selamat menggunakan internet! 😊`;

          if (getSubs?.["package"]) {
            if (getSubs?.["package"]?.["slug"] == "free") {
              const watermark = "\n\n_Sent via wiku.app_";
              messageWa = messageWa + watermark;
            }
          }
          let target = [
            {
              number: dataUsers.whatsappNo,
              message: messageWa,
            },
          ];
          console.log(whatsappDeviceToken,'ini token nya')
          await WhatsappClient.sendMessage(target, whatsappDeviceToken);

          // const transports = transporter(
          //   process.env.SMTP_HOST,
          //   process.env.SMTP_USERNAME,
          //   process.env.SMTP_PASSWORD,
          //   process.env.SMTP_PORT,
          // );
          // transports.sendMail({
          //   from: `Wiku ID <${process.env.FROM_MAIL}>`,
          //   to: dataUsers.email,
          //   subject: "Pembelian voucher",
          //   context: {
          //     title: "Pembayaran Berhasil",
          //     name: dataUsers.name,
          //     vendorName: vendor.name,
          //     invoice_id: getPaymentList.invoiceId,
          //     payment_type: getPaymentList?.["paymentMethod"] ?? "QRIS",
          //     harga: new Intl.NumberFormat("id-ID", {
          //       style: "currency",
          //       currency: "IDR",
          //       maximumFractionDigits: 0,
          //     }).format(getPaymentList.amount),
          //     tanggal: new Intl.DateTimeFormat("id-ID", {
          //       day: "numeric",
          //       month: "long",
          //       year: "numeric",
          //       hour: "2-digit",
          //       minute: "2-digit",
          //     }).format(getPaymentList.updatedAt),
          //     username: dataUsers.username || null,
          //     password: dataUsers.password || null,
          //     status: "Berhasil",
          //   },
          //   template: "notif_order",
          // });
        }
      }
    }
    

    return res.json({
      success: true,
      message: "Voucher berhasil di kirim",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: "Voucher gagal di buat",
    });
  }
};

function generateVoucherReseller(length, combination = "3", prefix) {
  const upperCaseLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const lowerCaseLetters = "abcdefghijklmnopqrstuvwxyz";
  const numbers = "0123456789";

  let characters = "";

  // Set character set based on combination
  switch (combination) {
    case "1":
      characters = upperCaseLetters + numbers;
      break;
    case "2":
      characters = lowerCaseLetters + numbers;
      break;
    case "3":
      characters = lowerCaseLetters;
      break;
    case "4":
      characters = upperCaseLetters;
      break;
    case "5":
      characters = numbers;
      break;
    default:
      throw new Error("Invalid combination. Please choose between 1 and 5.");
  }

  let voucher = "";
  if (prefix) {
    voucher += prefix;
  }
  // Generate the voucher with the given length
  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * characters.length);
    voucher += characters[randomIndex];
  }

  return voucher;
}

export const shopUpdate = async (req, res) => {
  try {
    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: req.body.mikrotikId,
      },
    });
    // return res.json(getVendor)
    const imageFile = req.files?.["file"];
    const vendorLogoFile = req.files?.["vendorLogoFile"];

    if (getVendor.bannerImage && imageFile) {
      await deleteFromGallery(getVendor.bannerImage);
    }

    let dataUpdate = {
      name: req.body.name,
      shopDescription: req.body.shopDescription,
      whatsappModuleId: req.body.whatsappModuleId
        ? Number(req.body.whatsappModuleId)
        : null,
    };

    if (vendorLogoFile) {
      if (getVendor.vendorLogo) {
        await deleteFromGallery(getVendor.vendorLogo);
      }
      let mimesLogo = vendorLogoFile.mimetype.split("/")[1];
      const uploadsLogo = await uploadToGallery(
        vendorLogoFile.tempFilePath,
        vendorLogoFile.name,
        vendorLogoFile.mimetype,
      );
      if (uploadsLogo.success) {
        dataUpdate["vendorLogo"] = uploadsLogo.url;
      }
    }

    if (imageFile) {
      const uploads = await uploadToGallery(
        imageFile.tempFilePath,
        imageFile.name,
        imageFile.mimetype,
      );
      if (uploads.success) {
        dataUpdate["bannerImage"] = uploads.url;
      }
    } else {
      if (getVendor.bannerImage && req.body.bannerImage == "") {
        dataUpdate["bannerImage"] = null;
        await deleteFromGallery(getVendor.bannerImage);
      }
    }

    // return res.json(dataUpdate)

    await Vendor.update(dataUpdate, {
      where: {
        id: getVendor.id,
      },
    });
    const getVendors = await Vendor.findByPk(getVendor.id);
    return res.json({
      success: true,
      message: "Toko berhasil di perbarui",
      data: getVendors,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: "Toko gagal di perbarui",
    });
  }
};

export const getListVoucherComment = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = null, field = null } = req.query;
    const vendorId = req.params.id;

    let whereCondition = {
      where: {
        vendorId: vendorId,
        isVisible: true,
      },
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    };

    if (field) {
      whereCondition["attributes"] = field.split(",");
    }

    const data = await VendorVoucherComment.findAndCountAll(whereCondition);

    return res.json({
      success: true,
      data: data,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: "Toko gagal di perbarui",
    });
  }
};

export const getCommentVoucher = async (req, res) => {
  try {
    const { id } = req.params;

    const getComment = await VendorVoucherComment.findOne({
      where: {
        historyPaymentId: id,
      },
    });

    return res.json({
      success: true,
      data: getComment,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: "Toko gagal di perbarui",
    });
  }
};

export const sendVoucherComment = async (req, res) => {
  try {
    const {
      message,
      historyPaymentId,
      vendorVoucherId,
      rating,
      vendorId,
      name,
    } = req.body;

    const createComment = await VendorVoucherComment.create({
      message,
      historyPaymentId,
      vendorVoucherId,
      rating,
      vendorId,
      name,
    });

    return res.json({
      success: true,
      data: createComment,
      message: "Penilaian berhasil di kirim",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: "Sepertinya ada yang salah",
    });
  }
};

export const getVoucherActiveList = async (req, res) => {
  try {
    const getVendor = await Vendor.findAll({
      where: {
        userId: req.userId,
      },
      include: {
        model: VendorMikrotik,
      },
    });

    let output = {
      totalActive: 0,
      totalInactive: 0,
      voucherActive: [],
      voucherInactive: [],
    };

    const getProfileMapping = await MappingProfile.findAll({
      where: {
        vendorMikrotikId: {
          [Op.in]: getVendor.map((item) => item.vendorMikrotikId),
        },
      },
      attributes: ["profile"],
      include: {
        model: VendorPackage,
        attributes: [],
        required: true,
        where: {
          type: "voucher",
          packageType: "hotspot",
        },
      },
    });

    for (let i = 0; i < getVendor.length; i++) {
      const dataMikrotik = getVendor[i].vendor_mikrotik;
      const clientMikrotik = new RouterOSAPI({
        host: decryptData(dataMikrotik.host),
        port: decryptData(dataMikrotik.port),
        user: decryptData(dataMikrotik.username),
        password: decryptData(dataMikrotik.password),
        logging: true,
      });
      try {
        await clientMikrotik.connect();
        const getHotspotActive = await clientMikrotik.write(
          "/ip/hotspot/active/print",
        );

        const getUserHotspot = await clientMikrotik.write(
          "/ip/hotspot/user/print",
        );

        let filterUserHotspot = getUserHotspot.filter((val) =>
          getProfileMapping.map((item) => item.profile).includes(val.profile),
        );

        const getAccountList = await AccountList.findAll({
          where: {
            username: {
              [Op.in]: getHotspotActive.map((item) => item.user),
            },
            accountType: "voucher",
            vendorId: {
              [Op.like]: `%${getVendor[i].id}%`,
            },
          },
        });

        let dataVoucherRadous = getAccountList.map((item) => {
          return {
            ".id": item.id,
            name: item.username,
            password: item.password,
            profile: item.profile,
            uptime: "0s",
            "bytes-in": "0",
            "bytes-out": "0",
            "packets-in": "0",
            "packets-out": "0",
            dynamic: "false",
            disabled: "false",
          };
        });

        let mergeUserHotspotInactive = [
          ...filterUserHotspot,
          ...dataVoucherRadous,
        ].filter(
          (val) =>
            !getHotspotActive.map((item) => item.user).includes(val.name),
        );
        let mergeUserHotspotActive = [
          ...filterUserHotspot,
          ...dataVoucherRadous,
        ].filter((val) =>
          getHotspotActive.map((item) => item.user).includes(val.name),
        );

        output.voucherActive = mergeUserHotspotActive.concat(
          mergeUserHotspotActive.map((item) => {
            return {
              ...item,
              ...{
                vendorMikrotikId: getVendor[i].vendorMikrotikId,
                vendorId: getVendor[i].id,
              },
            };
          }),
        );

        output.voucherInactive = mergeUserHotspotInactive.concat(
          mergeUserHotspotInactive.map((item) => {
            return {
              ...item,
              ...{
                vendorMikrotikId: getVendor[i].vendorMikrotikId,
                vendorId: getVendor[i].id,
              },
            };
          }),
        );

        output.totalActive = mergeUserHotspotActive.length;
        output.totalInactive = mergeUserHotspotInactive.length;
      } catch (error) {
        console.log(error);
      } finally {
        await clientMikrotik.close();
      }
    }

    return res.json({
      success: true,
      data: output,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
      data: [],
    });
  }
};

// Summary endpoint - returns only counts for performance
export const getVoucherSummaryByMikrotik = async (req, res) => {
  try {
    const { mikrotikId } = req.params;

    // Get vendor for this specific mikrotik
    const getVendor = await Vendor.findOne({
      where: {
        userId: req.userId,
        vendorMikrotikId: mikrotikId,
      },
      include: {
        model: VendorMikrotik,
      },
    });

    if (!getVendor || !getVendor.vendor_mikrotik) {
      return res.json({
        success: false,
        message: "Mikrotik tidak ditemukan",
        data: {
          totalActive: 0,
          totalInactive: 0,
          totalAll: 0,
        },
      });
    }

    // Get profile mapping for voucher hotspot type
    const getProfileMapping = await MappingProfile.findAll({
      where: {
        vendorMikrotikId: mikrotikId,
      },
      attributes: ["profile"],
      include: {
        model: VendorPackage,
        attributes: [],
        required: true,
        where: {
          type: "voucher",
          packageType: "hotspot",
        },
      },
    });

    const profileList = getProfileMapping.map((item) => item.profile);

    const dataMikrotik = getVendor.vendor_mikrotik;
    const clientMikrotik = new RouterOSAPI({
      host: decryptData(dataMikrotik.host),
      port: decryptData(dataMikrotik.port),
      user: decryptData(dataMikrotik.username),
      password: decryptData(dataMikrotik.password),
      logging: true,
    });

    let output = {
      totalActive: 0,
      totalInactive: 0,
      totalAll: 0,
    };

    try {
      await clientMikrotik.connect();

      // Get active hotspot sessions (only count)
      const getHotspotActive = await clientMikrotik.write(
        "/ip/hotspot/active/print",
      );

      // Get all hotspot users
      const getUserHotspot = await clientMikrotik.write(
        "/ip/hotspot/user/print",
      );

      // Filter users by voucher profiles
      let filterUserHotspot = getUserHotspot.filter((val) =>
        profileList.includes(val.profile),
      );

      // Get radius users count from AccountList
      const radiusCount = await AccountList.count({
        where: {
          accountType: "voucher",
          vendorId: {
            [Op.like]: `%${getVendor.id}%`,
          },
        },
        include: {
          model: VoucherGenerator,
          attributes: [],
          required: true,
          where: {
            useRadius: true,
          },
        },
      });

      // Get unique usernames from hotspot
      const hotspotUsernames = filterUserHotspot.map((u) => u.name);

      // Total all = hotspot users + radius users (minus duplicates)
      // For accurate count, we need to check duplicates
      const radiusUsernames = await AccountList.findAll({
        where: {
          accountType: "voucher",
          vendorId: {
            [Op.like]: `%${getVendor.id}%`,
          },
        },
        attributes: ["username"],
        include: {
          model: VoucherGenerator,
          attributes: [],
          required: true,
          where: {
            [Op.or]: {
              useRadius: true,
              statusGenerate: 0,
            },
          },
        },
      });

      const uniqueRadiusCount = radiusUsernames.filter(
        (ru) => !hotspotUsernames.includes(ru.username),
      ).length;

      const totalAll = filterUserHotspot.length + uniqueRadiusCount;

      // Active users from hotspot active
      const activeUsernames = getHotspotActive.map((item) => item.user);

      // Count active (users that are in activeUsernames)
      const activeCount = [
        ...filterUserHotspot.map((u) => u.name),
        ...radiusUsernames
          .filter((ru) => !hotspotUsernames.includes(ru.username))
          .map((ru) => ru.username),
      ].filter((name) => activeUsernames.includes(name)).length;

      output.totalActive = activeCount;
      output.totalInactive = totalAll - activeCount;
      output.totalAll = totalAll;
    } catch (error) {
      console.log("Mikrotik connection error:", error);
      return res.json({
        success: false,
        message: `Koneksi ke Mikrotik gagal: ${
          error.message || error.toString()
        }`,
        data: output,
      });
    } finally {
      await clientMikrotik.close();
    }

    return res.json({
      success: true,
      data: output,
      mikrotikId: mikrotikId,
      vendorId: getVendor.id,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
      data: {
        totalActive: 0,
        totalInactive: 0,
        totalAll: 0,
      },
    });
  }
};

// Optimized list endpoint with pagination - handles single Mikrotik for parallel calls from frontend
export const getVoucherActiveByMikrotik = async (req, res) => {
  try {
    const { mikrotikId } = req.params;
    const { page = 1, limit = 50, filter = "all", search = "", resellerId = null } = req.query;

    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);

    // Get vendor for this specific mikrotik
    const getVendor = await Vendor.findOne({
      where: {
        userId: req.userId,
        vendorMikrotikId: mikrotikId,
      },
      include: {
        model: VendorMikrotik,
      },
    });

    if (!getVendor || !getVendor.vendor_mikrotik) {
      return res.json({
        success: false,
        message: "Mikrotik tidak ditemukan",
        data: {
          voucherActive: [],
          voucherInactive: [],
          allUsers: [],
        },
      });
    }

    // Get profile mapping for voucher hotspot type
    const getProfileMapping = await MappingProfile.findAll({
      where: {
        vendorMikrotikId: mikrotikId,
      },
      attributes: ["profile"],
      include: {
        model: VendorPackage,
        attributes: [],
        required: true,
        where: {
          type: "voucher",
          packageType: "hotspot",
        },
      },
    });

    const profileList = getProfileMapping.map((item) => item.profile);

    const dataMikrotik = getVendor.vendor_mikrotik;
    const clientMikrotik = new RouterOSAPI({
      host: decryptData(dataMikrotik.host),
      port: decryptData(dataMikrotik.port),
      user: decryptData(dataMikrotik.username),
      password: decryptData(dataMikrotik.password),
      logging: true,
    });

    let output = {
      data: [],
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalItems: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
      totalActive: 0,
      totalInactive: 0,
      totalAll: 0,
    };

    try {
      await clientMikrotik.connect();

      // Get active hotspot sessions
      const getHotspotActive = await clientMikrotik.write(
        "/ip/hotspot/active/print",
      );

      // Get all hotspot users
      const getUserHotspot = await clientMikrotik.write(
        "/ip/hotspot/user/print",
      );

      // Filter users by voucher profiles
      let filterUserHotspot = getUserHotspot.filter((val) =>
        profileList.includes(val.profile),
      );

      // Get radius users from AccountList (for users not in hotspot/user/print)
      const getAccountList = await AccountList.findAll({
        where: {
          accountType: "voucher",
          vendorId: {
            [Op.like]: `%${getVendor.id}%`,
          },
        },
        include: {
          model: VoucherGenerator,
          attributes: [],
          required: true,
          where: {
            [Op.or]: {
              useRadius: true,
              statusGenerate: 0,
            },
          },
        },
      });

      // Convert AccountList to hotspot user format
      let dataVoucherRadius = getAccountList.map((item) => {
        return {
          ".id": item.id,
          name: item.username,
          password: item.password,
          profile: item.profile,
          "limit-uptime": item.limitUptime || "0s",
          uptime: "0s",
          "bytes-in": "0",
          "bytes-out": "0",
          "packets-in": "0",
          "packets-out": "0",
          dynamic: "false",
          disabled: "false",
          type: "radius",
        };
      });

      // Merge hotspot users and radius users, avoiding duplicates
      const hotspotUsernames = filterUserHotspot.map((u) => u.name);
      const uniqueRadiusUsers = dataVoucherRadius.filter(
        (ru) => !hotspotUsernames.includes(ru.name),
      );

      // Add vendorMikrotikId and vendorId to hotspot users
      const hotspotUsersWithIds = filterUserHotspot.map((item) => ({
        ...item,
        vendorMikrotikId: getVendor.vendorMikrotikId,
        vendorId: getVendor.id,
        type: "hotspot",
      }));

      // Add vendorMikrotikId and vendorId to radius users
      const radiusUsersWithIds = uniqueRadiusUsers.map((item) => ({
        ...item,
        vendorMikrotikId: getVendor.vendorMikrotikId,
        vendorId: getVendor.id,
      }));

      let targetUsernames = null;
      if (resellerId) {
        const resellerAccounts = await AccountList.findAll({
          attributes: ["username"],
          include: {
            model: VoucherGenerator,
            attributes: [],
            required: true,
            where: {
              resellerId: resellerId,
            },
          },
        });
        targetUsernames = resellerAccounts.map((a) => a.username);
      }

      // All users combined
      let allUsers = [...hotspotUsersWithIds, ...radiusUsersWithIds];
      if (targetUsernames) {
        allUsers = allUsers.filter((u) => targetUsernames.includes(u.name));
      }

      // Active users set from hotspot active
      const activeUsernames = getHotspotActive.map((item) => item.user);

      // Separate active and inactive (full lists for filtering)
      let voucherActive = allUsers.filter((val) =>
        activeUsernames.includes(val.name),
      );

      let voucherInactive = allUsers.filter(
        (val) => !activeUsernames.includes(val.name),
      );

      // Apply filter
      let filteredData = allUsers;
      if (filter === "active") {
        filteredData = voucherActive;
      } else if (filter === "inactive") {
        filteredData = voucherInactive;
      }

      // Apply search (by username/name)
      if (search) {
        const searchLower = search.toLowerCase();
        filteredData = filteredData.filter((item) =>
          item.name?.toLowerCase().includes(searchLower),
        );
      }

      // Calculate pagination
      const totalItems = filteredData.length;
      const totalPages = Math.ceil(totalItems / limitNum);
      const startIndex = (pageNum - 1) * limitNum;
      const endIndex = startIndex + limitNum;

      // Apply pagination
      const paginatedData = filteredData.slice(startIndex, endIndex);

      output.data = paginatedData;
      output.pagination = {
        page: pageNum,
        limit: limitNum,
        totalItems: totalItems,
        totalPages: totalPages,
        hasNextPage: pageNum < totalPages,
        hasPrevPage: pageNum > 1,
      };

      // Keep counts for backward compatibility
      output.totalActive = voucherActive.length;
      output.totalInactive = voucherInactive.length;
      output.totalAll = allUsers.length;

      // Add active session data to paginated data
      output.data = output.data.map((user) => {
        const activeSession = getHotspotActive.find(
          (a) => a.user === user.name,
        );
        return {
          ...user,
          activeSession: activeSession || null,
        };
      });
    } catch (error) {
      console.log("Mikrotik connection error:", error);
      return res.json({
        success: false,
        message: `Koneksi ke Mikrotik gagal: ${
          error.message || error.toString()
        }`,
        data: output,
      });
    } finally {
      await clientMikrotik.close();
    }

    return res.json({
      success: true,
      data: output,
      mikrotikId: mikrotikId,
      vendorId: getVendor.id,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
      data: [],
      pagination: {
        page: 1,
        limit: 50,
        totalItems: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
    });
  }
};

export const getVoucherComment = async (req, res) => {
  try {
    const { id } = req.params;
    const { page = 1, pageSize = 10 } = req.query;

    const offset = (page - 1) * pageSize;
    const limit = parseInt(pageSize);

    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: id,
      },
    });

    if (!getVendor) {
      return res.json({
        success: false,
        message: "Vendor tidak ditemukan",
      });
    }

    const getComment = await VendorVoucherComment.findAndCountAll({
      where: {
        vendorId: getVendor.id,
      },
      order: [["createdAt", "DESC"]],
      limit: limit,
      offset: offset,
    });

    return res.json({
      success: true,
      data: getComment.rows,
      totalRows: getComment.count,
      page: parseInt(page),
      pageSize: parseInt(pageSize),
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: "Sepertinya ada yang salah",
    });
  }
};

export const hideVoucherComment = async (req, res) => {
  try {
    const { id, isVisible } = req.body;
    await VendorVoucherComment.update({ isVisible }, { where: { id } });
    return res.json({
      success: true,
      message: "Berhasil update status komentar",
    });
  } catch (error) {
    console.log(error);
    return res.json({ success: false, message: "Gagal update status" });
  }
};

export const deleteVoucherComment = async (req, res) => {
  try {
    const { id } = req.params;
    await VendorVoucherComment.destroy({ where: { id } });
    return res.json({ success: true, message: "Berhasil hapus komentar" });
  } catch (error) {
    console.log(error);
    return res.json({ success: false, message: "Gagal hapus komentar" });
  }
};

export const replyVoucherComment = async (req, res) => {
  try {
    const { id, reply } = req.body;
    await VendorVoucherComment.update({ reply }, { where: { id } });
    return res.json({ success: true, message: "Berhasil balas komentar" });
  } catch (error) {
    console.log(error);
    return res.json({ success: false, message: "Gagal balas komentar" });
  }
};
