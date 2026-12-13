# Backend ISP

Backend pada repo ini adalah **kode sumber backend ISP** .
Konsep dan **semua alur mengikuti alur internal** — saat mengerjakan fitur, samakan alurnya dengan vendor,
hanya sesuaikan seperlunya untuk kebutuhan aplikasi ISP ini.

Lihat juga: `AGENTS.md` (root), `CHANGELOG.md` (root), `frontend/docs/*`.

---

## Cara kerja (WAJIB diikuti)

1. **Cek dulu alur yang sudah ada** sebelum menulis kode:
   - `repo referensi backend/src/routes/*` dan `repo referensi backend/src/controller/*` (route + controller),
   - `repo referensi frontend/src/views/vendor/*` (alur UI).
2. **Pakai endpoint yang sama** seperti vendor. Untuk ISP, mount versi baru di prefix `/isp/*`
   dengan sub-path yang sama, contoh: `/vendor/payment_settings/get` → `/isp/payment_settings/get`,
   `/vendor/withdraw` → `/isp/withdraw`.
3. **Edit controller yang sudah ada** (di `src/controller/vendor/*`) agar sesuai kebutuhan ISP —
   jangan membuat controller/file baru bila modulnya sudah ada (biar tidak ada fungsi terbengkalai).
4. Route backend **dipisah per domain** di `src/routes/isp/*` (jangan menumpuk di `index.js`).

---

## Peta endpoint: Vendor ↔ ISP

### Pembayaran (payment settings)

| Vendor (`/vendor/*`) | ISP (`/isp/*`) | Controller (`src/controller/vendor/`) |
| --- | --- | --- |
| `GET /vendor/payment_settings/get` | `GET /isp/payment_settings/get` | `settings.js` → `getPaymentSettings` |
| `POST /vendor/payment_settings/update` | `POST /isp/payment_settings/update` | `settings.js` → `updatePaymentSettings` |
| `GET /vendor/bank_account` | `GET /isp/payment_settings/bank` | `settings.js` → `getBankAccount` |
| — | `POST /isp/payment_settings/bank` | `settings.js` → `saveBankAccount` |
| — | `GET /isp/payment_settings/channels` | `settings.js` → `getTripayChannels` (channel Tripay) |

### Penarikan dana (withdrawal, mitra → ISP)

| Vendor (`/vendor/*`) | ISP (`/isp/*`) | Controller (`src/controller/vendor/dashboardController.js`) |
| --- | --- | --- |
| `POST /vendor/withdraw` | `POST /isp/withdraw` | `createWithdrawal` |
| `GET /vendor/withdraw_history` | `GET /isp/withdraw_history` | `getWithdrawalList` |
| `GET /vendor/withdraw/pending_summary` | `GET /isp/withdraw/pending_summary` | `pendingWithdrawRequestSummary` |
| — | `GET /isp/withdraw/balance` | `getWithdrawBalance` (saldo mitra) |
| — | `PUT /isp/withdraw/status/:id` | `updateWithdrawalStatus` (ISP setujui/tolak) |

> Route ISP di-mount via `src/routes/isp/payment.js` pada `routes/index.js`:
> `router.use("/isp", routerIspPayment);`

### Riwayat Transaksi (history_payment)

Controller: `src/controller/vendor/historyPayment.js` (dipakai apa adanya, scope `req.userId`).
Route ISP di-mount via `src/routes/isp/dashboard.js`. Halaman ISP: `views/transaction/Index.vue`
(route `/transaction`).

| Vendor (`/vendor/*`) | ISP (`/isp/*`) | Fungsi |
| --- | --- | --- |
| `GET /vendor/history_payment/list` | `GET /isp/history_payment/list` | `getHistoryPayment` |
| `GET /vendor/history_payment/list_by_member/:memberId` | `GET /isp/history_payment/list_by_member/:memberId` | `getHistoryPaymentByMember` |
| `GET /vendor/history_payment/detail/:invoiceId` | `GET /isp/history_payment/detail/:invoiceId` | `detailInvoice` |
| `GET /vendor/history_payment/payment_method_filter` | `GET /isp/history_payment/payment_method_filter` | `getPaymentMethodFilter` |
| `GET /vendor/history_payment/user_list_filter` | `GET /isp/history_payment/user_list_filter` | `getUserListFilter` |
| `GET /vendor/history_payment/get_history_balance` | `GET /isp/history_payment/get_history_balance` | `getHistoryBalance` |
| `GET /vendor/history_payment/pending_settlement_summary` | `GET /isp/history_payment/pending_settlement_summary` | `pendingSettlementSummary` |
| `POST /vendor/history_payment/create` | `POST /isp/history_payment/create` | `createInvoice` |
| `PUT /vendor/history_payment/update/:id` | `PUT /isp/history_payment/update/:id` | `updateInvoice` |
| `POST /vendor/history_payment/approve/:id` | `POST /isp/history_payment/approve/:id` | `approvePayment` |
| `POST /vendor/history_payment/approve_multiple` | `POST /isp/history_payment/approve_multiple` | `approveMultipleInvoice` |
| `DELETE /vendor/history_payment/delete/:id` | `DELETE /isp/history_payment/delete/:id` | `deleteInvoice` |
| `POST /vendor/history_payment/delete_multiple` | `POST /isp/history_payment/delete_multiple` | `deleteMultipleInvoice` |
| `POST /vendor/history_payment/send_message_customer` | `POST /isp/history_payment/send_message_customer` | `sendWhatsappCustomer` |
| `POST /vendor/history_payment/send_billing_message` | `POST /isp/history_payment/send_billing_message` | `sendBillingMessage` |

> **Catatan:** mount lama `/vendor/*` (`routes/vendor.js`) sudah **dihapus** — seluruh API kini
> di prefix `/isp/*` (lihat `src/routes/isp/*`). `routes/vendor.js` disimpan hanya sebagai referensi internal.

### Pemetaan ODP (odp_v2)

Controller reuse vendor. Route ISP: `src/routes/isp/master.js` (CRUD ODP) dan
`src/routes/isp/member.js` (pelanggan). Halaman ISP: `views/router/odp/Index.vue`
(route `/master/odp`). Catatan: `GET /isp/odp/list` memakai `mitraController.getIspOdpList`
(sudah diperluas dengan include Member + `independentMembers`, bentuk response
`{data:{rows,count}, independentMembers}`).

| Vendor (`/vendor/*`) | ISP (`/isp/*`) | Fungsi |
| --- | --- | --- |
| `GET /vendor/odp/list` | `GET /isp/odp/list` | `mitraController.getIspOdpList` (scope router milik akun) |
| `POST /vendor/odp/create` | `POST /isp/odp/create` | `odpController.createOdp` (butuh `mikrotikId` di akses user) |
| `PUT /vendor/odp/update/:id` | `PUT /isp/odp/update/:id` | `odpController.updateOdp` |
| `PUT /vendor/odp/update-location/:id` | `PUT /isp/odp/update-location/:id` | `odpController.updateLocation` |
| `DELETE /vendor/odp/delete/:id` | `DELETE /isp/odp/delete/:id` | `odpController.deleteOdp` |
| `GET /vendor/member/list` | `GET /isp/member/list` | `memberController.listMember` |
| `PUT /vendor/member/assign-odp` | `PUT /isp/member/assign-odp` | `memberController.assignMemberToOdp` |
| `PUT /vendor/member/update-simple/:id` | `PUT /isp/member/update-simple/:id` | `memberController.updateMemberSimple` |
| `PUT /vendor/member/update-location/:id` | `PUT /isp/member/update-location/:id` | `memberController.updateLocation` |

### Map Modules (module sidebar peta ODP)

Fitur ISP (kustom ISP). Module bawaan + custom disimpan di tabel **`map_modules`**
(migration `20261012000002-create-map-module.cjs`) — **bukan localStorage** — scope per `userId`
(mitra/staff ikut memakai data pemiliknya). Controller: `src/controller/isp/mapModuleController.js`,
route: `src/routes/isp/settings.js`. Module bawaan (`ODC`, `ODP`, `Pelanggan`, `Server`) di-seed
otomatis saat `list` dipanggil pertama kali dan tidak bisa diubah/dihapus.

| Endpoint | Fungsi |
| --- | --- |
| `GET /isp/map_modules/list` | `getList` (seed module bawaan lalu kembalikan semua row) |
| `POST /isp/map_modules/create` | `createModule` (custom; nama unik per user) |
| `PUT /isp/map_modules/update/:id` | `updateModule` (hanya custom; `type` tidak berubah) |
| `PUT /isp/map_modules/toggle/:id` | `toggleModule` (aktif/nonaktif) |
| `DELETE /isp/map_modules/delete/:id` | `deleteModule` (hanya custom) |

Frontend: `src/store/mapModuleStore.js` (fetch saat mount `SidebarIsp.vue`; key lama
`mapCustomModules`/`mapModulesEnabled` dihapus dari localStorage).

---

## Perbedaan yang disengaja (ISP vs vendor)

- Gateway **hanya Tripay** untuk ISP & mitra.
- Mitra hanya memilih **Metode Pembayaran Aktif**; kredensial Tripay diinput ISP.
- **ISP tidak mengajukan penarikan** (settlement masuk ke ISP); hanya **mitra** yang mengajukan,
  ISP memproses (setujui/tolak).
- Tanpa WhatsApp payment & tanpa pembayaran manual.
- Biaya admin: `full` (dibebankan pelanggan) / `subsidi` (sebagian) / `free` (gratis) — berlaku ISP & mitra.
- Penarikan: biaya layanan Rp 1.000; saldo dipotong saat pengajuan, dikembalikan bila ditolak.

Dokumentasi fitur lengkap: `frontend/docs/pembayaran-penarikan.md`.
