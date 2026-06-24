#!/usr/bin/env node
// SIMULASI FULL FLOW — KEBIJAKAN SUBSIDI Rp 1.000
// Berdasarkan data riil invoice INV-79098159531

const DATA = {
  member: { price: 149000, package: "Start" },
  invoice: { totalAmount: 149000, amount: 149000 },
  channel: { code: "QRIS", fee: { flat: 0, percent: 1.19 } },
};

const SETTLEMENT_PCT = 0.01;
const CAP = 1000; // customerAdminFee = subsidi Rp 1.000

function simulate(policy, cap) {
  const price = DATA.member.price;
  const channelPct = DATA.channel.fee.percent;
  const grossPct = channelPct + SETTLEMENT_PCT * 100; // MDR + 1%

  // ========== STEP 1: Admin fee berdasarkan policy ==========
  // gross-up dengan percent = MDR + 1%
  const finalAmount = Math.ceil(price / (1 - grossPct / 100));
  const actualGatewayFee = Math.ceil(finalAmount * (channelPct / 100));

  // Admin fee yang dibayar customer tergantung policy
  let customerFee; // admin fee di tagihan customer
  if (policy === 'full') {
    customerFee = actualGatewayFee;
  } else if (policy === 'subsidi') {
    customerFee = Math.min(actualGatewayFee, cap);
  } else {
    customerFee = 0; // free: customer bayar 0 admin fee
  }

  // TAPI: gross-up finalAmount selalu tetap (MDR + 1%)
  // Yang beda: customerFee yang ditampilkan di invoice
  // baseAmount untuk gross-up TETAP price (bukan price + customerFee)

  // amount_received setelah MDR actual
  const amountReceived = finalAmount - actualGatewayFee;
  const settlementFee = Math.ceil(amountReceived * SETTLEMENT_PCT);
  const wikuBank = amountReceived - settlementFee;

  // ========== STEP 2: Vendor balance ==========
  let vendorBalance;
  if (policy === 'full') {
    vendorBalance = price;
  } else if (policy === 'subsidi') {
    const subsidiVendor = Math.max(0, actualGatewayFee - cap);
    vendorBalance = price - subsidiVendor;
  } else {
    vendorBalance = price - actualGatewayFee;
  }
  vendorBalance = Math.max(0, vendorBalance);

  // ========== OUTPUT ==========
  const policyName = policy === 'full' ? 'FULL' : policy === 'subsidi' ? 'SUBSIDI (cap Rp 1.000)' : 'FREE';

  console.log(`\n━━━ ${policyName} ━━━`);
  console.log(`  Harga paket:           Rp ${price.toLocaleString('id-ID')}`);
  console.log(`  CustomerFee (tagihan): Rp ${customerFee.toLocaleString('id-ID')}`);
  console.log(`  finalAmount (dibayar): Rp ${finalAmount.toLocaleString('id-ID')}`);
  console.log(`  MDR TriPay:            Rp ${actualGatewayFee.toLocaleString('id-ID')}`);
  console.log(`  amount_received:       Rp ${amountReceived.toLocaleString('id-ID')}`);
  console.log(`  settlement 1%:         Rp ${settlementFee.toLocaleString('id-ID')}`);
  console.log(`  ════════════════════════════════`);
  console.log(`  💰 Vendor balance:     Rp ${vendorBalance.toLocaleString('id-ID')}`);
  console.log(`  🏦 Wiku di bank:       Rp ${wikuBank.toLocaleString('id-ID')}`);
  const profit = wikuBank - vendorBalance;
  console.log(`  💼 Wiku keep:          Rp ${profit.toLocaleString('id-ID')} ${profit >= 0 ? '✅' : '❌'}`);
  console.log(`  📊 + admin fee nanti:  Rp 1.000`);
  console.log(`  Total: ${profit >= 0 ? '✅' : '❌'} Rp ${(profit + 1000).toLocaleString('id-ID')}`);
}

console.log('╔══════════════════════════════════════════════╗');
console.log('║   SIMULASI 3 KEBIJAKAN FEE POLICY           ║');
console.log(`║   MDR Channel: ${DATA.channel.fee.percent}% + 1% (settlement) = ${(DATA.channel.fee.percent + 1).toFixed(2)}%     ║`);
console.log('╚══════════════════════════════════════════════╝');

simulate('full');
simulate('subsidi', CAP);
simulate('free');

console.log('\n═══════════════════════════════════════════');
console.log('  KESIMPULAN');
console.log('═══════════════════════════════════════════');
console.log(`
  FULL:     Customer bayar semua MDR. Vendor dapat FULL harga.
            Wiku untung Rp 18 + Rp 1.000 admin fee.

  SUBSIDI:  Customer bayar max Rp ${CAP.toLocaleString('id-ID')} admin fee.
            Vendor menanggung sisa MDR.
            Vendor dapat lebih sedikit, Wiku untung lebih besar.

  FREE:     Vendor tanggung semua MDR.
            Vendor dapat paling sedikit, Wiku untung paling besar.
`);
