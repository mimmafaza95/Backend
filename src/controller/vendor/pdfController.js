import * as Sentry from "@sentry/node";
import puppeteer from "puppeteer";

/**
 * Generate Voucher PDF using Puppeteer
 * Renders HTML template to high-quality PDF
 */
export const generateVoucherPdf = async (req, res) => {
  let browser = null;

  try {
    const { htmlContent, filename = "voucher.pdf", pageSize = "A4" } = req.body;

    // Ensure landscape is a boolean
    let landscape = req.body.landscape;
    if (typeof landscape === "string") {
      landscape = landscape === "true";
    } else if (typeof landscape !== "boolean") {
      landscape = false;
    }

    // Ensure margin is an object with proper values
    let margin = req.body.margin;
    if (!margin || typeof margin !== "object") {
      margin = { top: "10mm", right: "10mm", bottom: "10mm", left: "10mm" };
    }

    if (!htmlContent) {
      return res.status(400).json({
        success: false,
        message: "HTML content is required",
      });
    }

    let dataHtml = htmlContent.replace(/wiku:/g, "");
    // Launch Puppeteer browser
    browser = await puppeteer.launch({
      headless: "new",
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-accelerated-2d-canvas",
        "--disable-gpu",
        "--font-render-hinting=none",
      ],
    });

    const page = await browser.newPage();

    // Set viewport for consistent rendering
    await page.setViewport({
      width: 794, // A4 width in pixels at 96 DPI
      height: 1123, // A4 height in pixels at 96 DPI
      deviceScaleFactor: 2, // Higher quality
    });

    // Full HTML document with embedded styles
    const fullHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
        <style>
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          
          body {
            margin: 0;
            padding: 0;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            background: white;
          }
          
          /* Voucher grid layout */
          .voucher-pdf-container {
            padding: 10px;
            width: 100%;
          }
          
          .voucher-grid {
            display: grid;
            gap: 8px;
            width: 100%;
          }
          
          .voucher-grid.cols-2 { grid-template-columns: repeat(2, 1fr); }
          .voucher-grid.cols-3 { grid-template-columns: repeat(3, 1fr); }
          .voucher-grid.cols-4 { grid-template-columns: repeat(4, 1fr); }
          
          .voucher-item {
            break-inside: avoid;
            page-break-inside: avoid;
          }
          
          /* Images */
          img {
            max-width: 100%;
            height: auto;
            display: block;
          }
        </style>
      </head>
      <body>
        ${dataHtml}
      </body>
      </html>
    `;

    // Set page content
    await page.setContent(fullHtml, {
      waitUntil: ["domcontentloaded", "networkidle0"],
      timeout: 30000,
    });

    // Wait for Tailwind CSS to compile (important for CDN)
    await page
      .waitForFunction(
        () => {
          // Check if Tailwind has processed the page
          const styles = document.querySelectorAll("style");
          return styles.length > 0;
        },
        { timeout: 10000 },
      )
      .catch(() => {
        console.log("Tailwind wait timeout, continuing...");
      });

    // Small delay for CSS to fully apply
    await new Promise((resolve) => setTimeout(resolve, 500));

    // Wait for images to load
    await page.evaluate(() => {
      return Promise.all(
        Array.from(document.images)
          .filter((img) => !img.complete)
          .map(
            (img) =>
              new Promise((resolve, reject) => {
                img.onload = resolve;
                img.onerror = resolve; // Don't fail on image errors
              }),
          ),
      );
    });

    // Generate PDF
    console.log("Generating PDF with options:", {
      format: pageSize,
      landscape,
      margin,
    });

    const pdfBuffer = await page.pdf({
      format: pageSize,
      landscape: Boolean(landscape),
      margin: margin,
      printBackground: true,
      preferCSSPageSize: false,
    });

    console.log("PDF generated, buffer size:", pdfBuffer.length);

    // Close browser
    await browser.close();
    browser = null;

    // Set response headers for PDF
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Length", pdfBuffer.length);
    res.setHeader("Cache-Control", "no-cache");

    // Send buffer and end response
    return res.end(pdfBuffer);
  } catch (error) {
    console.error("PDF Generation Error:", error);
    Sentry.captureException(error);

    // Ensure browser is closed on error
    if (browser) {
      await browser.close();
    }

    return res.status(500).json({
      success: false,
      message: "Failed to generate PDF: " + error.message,
    });
  }
};

export default {
  generateVoucherPdf,
};
