require('dotenv').config({ path: './.env' });
const db = require('./src/config/database').default;
const HistoryPayment = require('./src/models/HistoryPayment').default;
const Vendor = require('./src/models/Vendor').default;
const CompanyInformation = require('./src/models/CompanyInformation').default;

async function checkInvoice() {
  try {
    const invoiceIdArg = process.argv[2] || 119604;
    const invoice = await HistoryPayment.findOne({
      where: { id: invoiceIdArg },
      include: [
        { 
          model: Vendor,
          include: [{ model: CompanyInformation }]
        }
      ]
    });
    
    if (!invoice) {
        console.log(`Invoice ${invoiceIdArg} not found`);
        process.exit(0);
    }
    
    console.log(`=== Invoice Details (${invoiceIdArg}) ===`);
    const data = invoice.toJSON();
    console.log(JSON.stringify(data, null, 2));
    
    console.log("\n=== Checking against settlement criteria ===");
    const settlementDate = new Date();
    settlementDate.setHours(0,0,0,0);
    
    const criteria = {
        isSettled: data.isSettled === (false || 0),
        approveBy: data.approveBy === "system",
        status: data.status === "SUCCESS",
        dateCheck: new Date(data.approveDate) < settlementDate,
        paymentType: ["payment_subscription"].includes(data.paymentType)
    };
    
    console.log("1. isSettled is false:", criteria.isSettled);
    console.log("2. approveBy is system:", criteria.approveBy);
    console.log("3. status is SUCCESS:", criteria.status);
    console.log("4. approveDate < Today 00:00:", criteria.dateCheck, `(ApproveDate: ${data.approveDate}, Today: ${settlementDate.toISOString()})`);
    console.log("5. paymentType is subscription:", criteria.paymentType);
    
    if (Object.values(criteria).every(v => v === true)) {
        console.log("\n✅ This invoice SHOULD have been settled.");
    } else {
        console.log("\n❌ This invoice does NOT meet settlement criteria.");
        if (data.approveBy !== "system") {
            console.log("   -> Reason: approveBy is not 'system'. It is: '" + data.approveBy + "'");
        }
        if (data.status !== "SUCCESS") {
            console.log("   -> Reason: status is: '" + data.status + "'");
        }
        if (!(new Date(data.approveDate) < settlementDate)) {
            console.log("   -> Reason: approveDate is not older than today.");
        }
    }

    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}

checkInvoice();
