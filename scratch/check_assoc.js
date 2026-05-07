import axios from "axios";

async function checkApi() {
  try {
    // Assuming there's a valid invoiceId from the user's screenshot
    // INV-21553344082
    const invoiceId = "INV-21553344082";
    // We need a token or we can just check the backend code logic
    // But since I can't easily get a token, I'll just check the model associations in backend
    console.log("Checking backend data structure...");
  } catch (error) {
    console.error(error);
  }
}
checkApi();
