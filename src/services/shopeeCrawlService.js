import axios from "axios";
import puppeteer from "puppeteer";
import * as Sentry from "@sentry/node";

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
];

const getRandomUA = () => USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

const parsePrice = (val) => {
  if (!val) return null;
  if (typeof val === "number") return val;
  const cleaned = String(val).replace(/[^0-9]/g, "");
  return cleaned ? parseInt(cleaned, 10) : null;
};

const formatPriceFromCents = (cents) => {
  if (!cents) return null;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
  }).format(cents);
};

const isShortUrl = (url) => {
  return /s\.shopee\.(co\.id|com|vn|ph|th|tw|sg|my|co\.th)\/[A-Za-z0-9]+/.test(url);
};

const resolveShortUrl = async (url) => {
  try {
    const response = await axios.head(url, {
      headers: { "User-Agent": getRandomUA() },
      maxRedirects: 0,
      timeout: 10000,
      validateStatus: (status) => status >= 200 && status < 400,
    });
    const location = response.headers.location;
    if (location) return location;
  } catch (err) {
    if (err.response?.headers?.location) {
      return err.response.headers.location;
    }
  }
  return url;
};

const extractIdsFromUrl = (url) => {
  const patterns = [
    /shopee\.co\.id\/.*?(\d+)\/(\d+)/,
    /shopee\.co\.id\/product\/(\d+)\/(\d+)/,
    /shopee\.co\.id\/.*i\.(\d+)\.(\d+)/,
    /shopee\.\w+\.?\w*\/.*?(\d+)\/(\d+)/,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) {
      return { shopId: match[1], itemId: match[2] };
    }
  }
  return null;
};

const crawlViaApi = async (url) => {
  const ids = extractIdsFromUrl(url);
  if (!ids) return { success: false, message: "Tidak bisa extract shopId/itemId dari URL" };

  const { shopId, itemId } = ids;
  const apiUrl = `https://shopee.co.id/api/v4/item/get?shopid=${shopId}&itemid=${itemId}`;

  const response = await axios.get(apiUrl, {
    headers: {
      "User-Agent": getRandomUA(),
      Accept: "application/json",
      "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
      Referer: url,
      "X-Shopee-Language": "id",
      "X-Requested-With": "XMLHttpRequest",
      "X-API-SOURCE": "pc",
    },
    timeout: 15000,
  });

  const data = response.data?.data;
  if (!data) return { success: false, message: "Data produk tidak ditemukan dari API Shopee" };

  const title = data.name || null;

  let price = null;
  let priceRaw = null;
  if (data.price_min) {
    priceRaw = data.price_min;
    price = formatPriceFromCents(data.price_min);
  } else if (data.price) {
    priceRaw = data.price;
    price = formatPriceFromCents(data.price);
  }

  let imageUrl = null;
  if (data.image) {
    imageUrl = `https://cf.shopee.co.id/file/${data.image}`;
  } else if (data.images && data.images.length > 0) {
    imageUrl = `https://cf.shopee.co.id/file/${data.images[0]}`;
  }

  const description = data.description || null;

  if (!title) return { success: false, message: "Gagal mengambil data dari API Shopee" };

  return {
    success: true,
    data: { title, price, priceRaw, imageUrl, description, crawledAt: new Date() },
    source: "api",
  };
};

const crawlViaMetaTags = async (url) => {
  const response = await axios.get(url, {
    headers: {
      "User-Agent": "WhatsApp/2.24.2.76 iOS/17.4.1",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "id-ID,id;q=0.9",
    },
    timeout: 15000,
    maxRedirects: 5,
  });

  const html = response.data;

  const getMeta = (property) => {
    const regex = new RegExp(
      `<meta[^>]+(?:property|name)=["']${property}["'][^>]+content=["']([^"']+)["']`,
      "i"
    );
    const match = html.match(regex);
    if (match) return match[1];
    const regex2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${property}["']`,
      "i"
    );
    const match2 = html.match(regex2);
    return match2 ? match2[1] : null;
  };

  const title =
    getMeta("og:title") ||
    (() => {
      const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      return m ? m[1].trim() : null;
    })();

  const imageUrl = getMeta("og:image");
  const description = getMeta("og:description") || getMeta("description");
  const priceRaw = parsePrice(getMeta("product:price:amount"));
  const price = priceRaw ? formatPriceFromCents(priceRaw) : null;

  if (!title || title.includes("Shopee")) {
    return { success: false, message: "Meta tags tidak mengandung data produk" };
  }

  return {
    success: true,
    data: { title, price, priceRaw, imageUrl, description, crawledAt: new Date() },
    source: "meta",
  };
};

const crawlViaPuppeteer = async (url) => {
  let browser = null;
  try {
    browser = await puppeteer.launch({
      headless: "new",
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-blink-features=AutomationControlled",
        "--window-size=1366,768",
      ],
    });

    const page = await browser.newPage();
    await page.setUserAgent(getRandomUA());
    await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });

    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => false });
      Object.defineProperty(navigator, "plugins", {
        get: () => [1, 2, 3, 4, 5],
      });
      Object.defineProperty(navigator, "languages", {
        get: () => ["id-ID", "id", "en-US", "en"],
      });
      window.chrome = { runtime: {} };
    });

    await page.setExtraHTTPHeaders({
      "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
    });

    await page.goto(url, { waitUntil: "networkidle2", timeout: 30000 });
    await new Promise((resolve) => setTimeout(resolve, 4000));

    const productData = await page.evaluate(() => {
      const getText = (selectors) => {
        for (const sel of selectors) {
          const el = document.querySelector(sel);
          if (el && el.textContent.trim()) return el.textContent.trim();
        }
        return null;
      };

      const getImg = (selectors) => {
        for (const sel of selectors) {
          const el = document.querySelector(sel);
          if (el) {
            const src =
              el.src ||
              el.getAttribute("data-src") ||
              el.querySelector("img")?.src ||
              el.querySelector("img")?.getAttribute("data-src");
            if (src && !src.includes("data:image")) return src;
          }
        }
        return null;
      };

      const title = getText([
        'div[data-testid="PDP.ProductTitle"]',
        "h1.pdp-mod-product-badge-title",
        '[class*="ProductTitle"]',
        "h1[class*='title']",
        "h1",
        'meta[property="og:title"]',
      ]);

      const price = getText([
        'div[data-testid="PDP.productPrice"]',
        '[class*="ProductPrice"]',
        "span[class*='price']",
        'div[class*="price"] span',
        'meta[property="product:price:amount"]',
      ]);

      const image = getImg([
        'div[data-testid="PDP.MainImage"] img',
        "div[class*='gallery'] img",
        "img[class*='pdp-mod-common-image']",
        'meta[property="og:image"]',
      ]);

      const description = getText([
        'div[data-testid="PDP.ProductDescription"]',
        '[class*="ProductDescription"]',
        'meta[property="og:description"]',
      ]);

      return { title, price, image, description };
    });

    await browser.close();

    if (!productData.title) {
      return { success: false, message: "Puppeteer tidak bisa extract data produk" };
    }

    return {
      success: true,
      data: {
        title: productData.title,
        price: productData.price,
        priceRaw: parsePrice(productData.price),
        imageUrl: productData.image,
        description: productData.description,
        crawledAt: new Date(),
      },
      source: "puppeteer",
    };
  } catch (error) {
    if (browser) await browser.close();
    throw error;
  }
};

export const crawlShopeeProduct = async (url) => {
  try {
    if (!url || !url.includes("shopee")) {
      return { success: false, message: "URL harus berupa link produk Shopee" };
    }

    try {
      const metaResult = await crawlViaMetaTags(url);
      if (metaResult.success) {
        return metaResult;
      }
    } catch (err) {
      console.log(`[ShopeeCrawl] MetaTags failed:`, err.message);
    }

    const resolvedUrl = isShortUrl(url) ? await resolveShortUrl(url) : url;
    console.log(`[ShopeeCrawl] Resolved URL: ${resolvedUrl}`);

    for (const strategy of [crawlViaApi, crawlViaPuppeteer]) {
      try {
        const result = await strategy(resolvedUrl);
        if (result.success) {
          return result;
        }
      } catch (err) {
        console.log(`[ShopeeCrawl] Strategy failed:`, err.message);
        continue;
      }
    }

    return {
      success: false,
      message:
        "Semua metode crawl gagal. Shopee mungkin memblokir akses. Silakan input data produk secara manual.",
    };
  } catch (error) {
    Sentry.captureException(error);
    return {
      success: false,
      message: `Gagal crawl produk: ${error.message}`,
    };
  }
};
