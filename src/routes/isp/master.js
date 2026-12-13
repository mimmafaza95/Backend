import express from "express";
import * as IspPkg from "../../controller/isp/packageController.js";
import * as IspTax from "../../controller/isp/taxController.js";
import * as IspDisc from "../../controller/isp/discountController.js";
import * as VendorDiscount from "../../controller/vendor/discountController.js";
import * as IspRegion from "../../controller/vendor/regionController.js";
import * as CoaController from "../../controller/vendor/coaController.js";
import * as OdpControl from "../../controller/vendor/odpController.js";

const router = express.Router();

// Paket
router.get("/package/list", IspPkg.getIspPackageList);
router.get("/package/all_mapping", IspPkg.getAllMappingProfileIsp);
router.post("/package/create", IspPkg.createIspPackage);
router.put("/package/update/:id", IspPkg.updateIspPackage);
router.delete("/package/delete/:id", IspPkg.deleteIspPackage);

// Pajak
router.get("/tax/list", IspTax.getTaxList);
router.post("/tax/create", IspTax.createTax);
router.put("/tax/update/:id", IspTax.updateTax);
router.delete("/tax/delete/:id", IspTax.deleteTax);

// Diskon
router.get("/discount/list", IspDisc.getDiscountList);
router.get("/discount/active", VendorDiscount.getActiveDiscounts);
router.post("/discount/create", IspDisc.createDiscount);
router.put("/discount/update/:id", IspDisc.updateDiscount);
router.delete("/discount/delete/:id", IspDisc.deleteDiscount);

// Wilayah
router.get("/region/list", IspRegion.getRegionList);
router.get("/region/detail/:id", IspRegion.getRegionDetail);
router.get("/region/map", IspRegion.getRegionMap);
router.get("/region/search-boundary", IspRegion.searchBoundary);
router.get("/region/boundary", IspRegion.getBoundary);
router.post("/region/create", IspRegion.createRegion);
router.put("/region/update/:id", IspRegion.updateRegion);
router.delete("/region/delete/:id", IspRegion.deleteRegion);

// ODP/ODC (halaman pemetaan /master/odp — alur sama dengan platform vendor/odp/*)
router.post("/odp/create", OdpControl.createOdp);
router.put("/odp/update/:id", OdpControl.updateOdp);
router.put("/odp/update-location/:id", OdpControl.updateLocation);
router.delete("/odp/delete/:id", OdpControl.deleteOdp);

// COA
router.get("/chart_of_account/list", CoaController.listCoa);
router.post("/chart_of_account/create", CoaController.createCoa);
router.put("/chart_of_account/update/:id", CoaController.updateCoa);
router.delete("/chart_of_account/delete/:id", CoaController.deleteCoa);

export default router;
