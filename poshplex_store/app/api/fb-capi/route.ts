import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "crypto";
import dns from "dns";

// Prefer IPv4 DNS results so Docker containers don't hit intermittent IPv6 ETIMEDOUT to graph.facebook.com
try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
  // Ignore on runtimes where setDefaultResultOrder is unsupported
}

async function dispatchToMetaCapi(url: string, body: string): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(8000),
      });
      if (res.status < 500 || attempt === 1) {
        return res;
      }
      lastError = new Error(`Meta Graph API HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
      if (attempt === 1) throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw lastError;
}

const hashData = (
  val: string | undefined,
  type: "text" | "phone" | "gender" | "dob" | "zip" | "alpha" | "country" = "text"
): string | undefined => {
  if (!val) return undefined;
  let clean = String(val).trim().toLowerCase();
  if (!clean) return undefined;

  if (type === "phone") {
    clean = clean.replace(/\D/g, "");
    if (clean.startsWith("01") && clean.length === 11) {
      clean = "88" + clean;
    } else if (clean.startsWith("1") && clean.length === 10) {
      clean = "880" + clean;
    }
    if (clean.length < 8) return undefined;
  } else if (type === "gender") {
    // Meta expects 'm' or 'f'
    if (clean.startsWith("m")) clean = "m";
    else if (clean.startsWith("f")) clean = "f";
    else return undefined;
  } else if (type === "dob") {
    // Meta expects YYYYMMDD
    clean = clean.replace(/\D/g, "");
    if (clean.length !== 8) return undefined;
  } else if (type === "zip") {
    // Meta expects lowercase alphanumeric, no spaces, no dashes
    clean = clean.replace(/[\s\-]/g, "");
    if (!clean) return undefined;
  } else if (type === "alpha") {
    // Transliterate known Bengali name words to English for maximum Meta match quality
    const words = clean.split(/\s+/);
    const transliterated = words.map(w => BENGALI_TO_ENGLISH_NAME_MAP[w.trim()] || w.trim());
    clean = transliterated.join("");
    // Remove punctuation, digits, symbols, spaces - retain lowercase alphabetic letters (including UTF-8)
    clean = clean.replace(/[\d\s.,\/#!$%\^&\*;:{}=\-_`~()\[\]<>?"'@\\|]/g, "").toLowerCase();
    if (!clean) return undefined;
  } else if (type === "country") {
    // Meta expects 2-letter ISO code in lowercase
    clean = clean.replace(/[^a-z]/g, "").slice(0, 2);
    if (!clean) return undefined;
  }

  return crypto.createHash("sha256").update(clean).digest("hex");
};

const BENGALI_TO_ENGLISH_NAME_MAP: Record<string, string> = {
  "মোহাম্মদ": "mohammad",
  "মুহাম্মদ": "muhammad",
  "মোঃ": "md",
  "মো": "md",
  "মোস্তফা": "mostafa",
  "নাহিদ": "nahid",
  "হাসান": "hasan",
  "হোসেন": "hossain",
  "হোসাইন": "hossain",
  "রায়হান": "rayhan",
  "মাহির": "mahir",
  "খান": "khan",
  "আহমেদ": "ahmed",
  "আহমদ": "ahmed",
  "আলী": "ali",
  "শেখ": "sheikh",
  "চৌধুরী": "chowdhury",
  "কাজী": "kazi",
  "সৈয়দ": "syed",
  "ইসলাম": "islam",
  "রহমান": "rahman",
  "করিম": "karim",
  "আলম": "alam",
  "তানভীর": "tanvir",
  "আরিফ": "arif",
  "সাকিব": "sakib",
  "রাকিব": "rakib",
  "মেহেদী": "mehedi",
  "সিয়াম": "siam",
  "রোহান": "rohan",
  "ফারহান": "farhan",
  "ফয়সাল": "faisal",
  "জাহিদ": "jahid",
  "শাকিল": "shakil",
  "সাব্বির": "sabbir",
  "শাহরিয়ার": "shahriar",
  "আসাদ": "asad",
  "আসিফ": "asif",
  "কৌশিক": "koushik",
  "কৌশীদ": "koushid",
  "মাদানী": "madni",
  "জাকারিয়া": "zakaria",
  "মাশিয়ুল": "mashiul",
  "নুসরাত": "nusrat",
  "ফাতেমা": "fatema",
  "আয়েশা": "aisha",
  "সুমাইয়া": "sumaiya",
  "মিম": "mim",
  "সাদিয়া": "sadia",
  "তাসনিম": "tasnim",
  "আফরিন": "afrin",
  "শারমিন": "sharmin",
  "বেগম": "begum",
  "খাতুন": "khatun",
  "আক্তার": "akter",
  "মারুফা": "marufa",
  "তানজিনা": "tanjina",
  "রোকেয়া": "rokeya",
  "তাসলিমা": "taslima"
};

const BANGLADESH_DISTRICT_ZIP_MAP: Record<string, string> = {
  dhaka: "1200",
  "dhaka city": "1200",
  "dhaka sub-urban": "1340",
  savar: "1340",
  keraniganj: "1310",
  dhanmondi: "1209",
  gulshan: "1212",
  banani: "1213",
  uttara: "1230",
  mirpur: "1216",
  mohammadpur: "1207",
  motijheel: "1000",
  badda: "1214",
  khilgaon: "1219",
  tongi: "1710",
  demra: "1360",
  jatrabari: "1204",
  gazipur: "1700",
  narayanganj: "1400",
  naraynganj: "1400",
  tangail: "1900",
  narsingdi: "1600",
  narshindi: "1600",
  faridpur: "7800",
  manikganj: "1800",
  munshiganj: "1500",
  gopalganj: "8100",
  madaripur: "7900",
  rajbari: "7700",
  shariatpur: "8000",
  kishoreganj: "2300",
  chattogram: "4000",
  chittagong: "4000",
  coxsbazar: "4700",
  "cox's bazar": "4700",
  cumilla: "3500",
  comilla: "3500",
  feni: "3900",
  brahmanbaria: "3400",
  noakhali: "3800",
  chandpur: "3600",
  lakshmipur: "3700",
  laxmipur: "3700",
  bandarban: "4600",
  khagrachori: "4400",
  khagrachari: "4400",
  rangamati: "4500",
  sylhet: "3100",
  moulvibazar: "3200",
  habiganj: "3300",
  sunamganj: "3000",
  rajshahi: "6000",
  bogura: "5800",
  bogra: "5800",
  pabna: "6600",
  sirajganj: "6700",
  naogaon: "6500",
  natore: "6400",
  chapainawabganj: "6300",
  chapai: "6300",
  joypurhat: "5900",
  khulna: "9000",
  jashore: "7400",
  jessore: "7400",
  kushtia: "7000",
  kustia: "7000",
  satkhira: "9400",
  shatkhira: "9400",
  bagerhat: "9300",
  chuadanga: "7200",
  jhenaidah: "7300",
  magura: "7600",
  meherpur: "7100",
  narail: "7500",
  barishal: "8200",
  patuakhali: "8600",
  bhola: "8300",
  pirojpur: "8500",
  barguna: "8700",
  jhalokati: "8400",
  rangpur: "5400",
  dinajpur: "5200",
  gaibandha: "5700",
  kurigram: "5600",
  lalmonirhat: "5500",
  nilphamari: "5300",
  panchagarh: "5000",
  panchgarh: "5000",
  thakurgaon: "5100",
  mymensingh: "2200",
  jamalpur: "2000",
  netrokona: "2400",
  sherpur: "2100",
};

const resolveBangladeshZipServer = (cityOrRegion?: string): string => {
  if (!cityOrRegion) return "1200";
  const clean = cityOrRegion.trim().toLowerCase();
  for (const [key, zip] of Object.entries(BANGLADESH_DISTRICT_ZIP_MAP)) {
    if (clean.includes(key) || key.includes(clean)) return zip;
  }
  return "1200";
};

const splitFullNameServer = (fullName?: string): { fn?: string; ln?: string } => {
  if (!fullName) return {};
  let clean = fullName
    .trim()
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g, " ")
    .replace(/\s+/g, " ");
  if (!clean) return {};

  // Transliterate known Bengali name words to English
  const words = clean.split(" ");
  const transliterated = words.map(w => BENGALI_TO_ENGLISH_NAME_MAP[w.trim()] || w.trim());
  clean = transliterated.join(" ");

  const parts = clean.split(" ").filter(Boolean);
  if (parts.length === 0) return {};
  if (parts.length === 1) {
    return { fn: parts[0], ln: parts[0] };
  }
  const PREFIXES = ["md", "mohammad", "mohammed", "mst", "most", "syed", "kazi", "mir", "sheikh", "sk"];
  if (parts.length >= 3 && PREFIXES.includes(parts[0].toLowerCase())) {
    return {
      fn: `${parts[0]} ${parts[1]}`,
      ln: parts.slice(2).join(" ") || parts[1],
    };
  }
  return {
    fn: parts[0],
    ln: parts.slice(1).join(" ") || parts[0],
  };
};

const inferGenderFromNameServer = (name?: string): "m" | "f" | undefined => {
  if (!name) return undefined;
  const clean = name.trim().toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g, " ");
  const tokens = clean.split(/\s+/).filter(Boolean);

  const MALE_TOKENS = [
    "md", "mohammad", "mohammed", "muhammad", "khan", "ahmed", "ahmad", "hasan", 
    "hassan", "hossain", "hussain", "ali", "sheikh", "sk", "mahir", "nahid", 
    "rohan", "siam", "tanvir", "arif", "sabbir", "jahid", "shakil", "rayhan", 
    "asif", "rakib", "alif", "mehedi", "saad", "farhan", "faisal", "shahriar",
    "kazi", "syed", "mir", "chowdhury"
  ];

  const FEMALE_TOKENS = [
    "mst", "most", "begum", "khatun", "akter", "akther", "jannat", "fatema", 
    "fatima", "nusrat", "tanjina", "marufa", "aisha", "sumaiya", "mim", 
    "sadia", "tasnim", "afroza", "sharmin", "nargis", "ruma", "shirin", 
    "shila", "farzana", "parvin", "sabina", "sultana", "rokeya", "taslima"
  ];

  for (const t of tokens) {
    if (FEMALE_TOKENS.includes(t)) return "f";
  }
  for (const t of tokens) {
    if (MALE_TOKENS.includes(t)) return "m";
  }
  return undefined;
};

/**
 * Check if an IPv4 address falls inside a CIDR range (e.g. Cloudflare edge proxy ranges)
 */
const ipv4ToInt = (ip: string): number | null => {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
    num = (num << 8) | octet;
  }
  return num >>> 0;
};

const isInCidrV4 = (ip: string, cidr: string): boolean => {
  const [range, bitsStr] = cidr.split("/");
  const ipInt = ipv4ToInt(ip);
  const rangeInt = ipv4ToInt(range);
  const bits = Number(bitsStr);
  if (ipInt === null || rangeInt === null || !Number.isInteger(bits)) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipInt & mask) === (rangeInt & mask);
};

const CLOUDFLARE_IPV4_CIDRS = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
];

const SERVER_ORIGIN_IPS = new Set(["185.227.134.236"]);

const CLOUDFLARE_IPV6_PREFIXES = [
  "2400:cb00:",
  "2606:4700:",
  "2803:f800:",
  "2405:b500:",
  "2405:8100:",
  "2a06:98c0:",
  "2c0f:f248:",
];

/**
 * Check if an IP address belongs to private, loopback, reserved, origin server, or (optionally) CDN proxy subnets
 */
const isPrivateOrReservedIP = (ip: string, allowCdnRanges = false): boolean => {
  const clean = ip.trim().toLowerCase().replace(/^::ffff:/, "");
  if (
    clean === "0.0.0.0" ||
    clean === "1.2.3.4" ||
    clean === "127.0.0.1" ||
    SERVER_ORIGIN_IPS.has(clean) ||
    clean.startsWith("127.") ||
    clean.startsWith("10.") ||
    clean.startsWith("192.168.") ||
    clean.startsWith("169.254.")
  ) {
    return true;
  }
  if (clean.startsWith("172.")) {
    const parts = clean.split(".");
    if (parts.length > 1) {
      const secondOctet = parseInt(parts[1], 10);
      if (secondOctet >= 16 && secondOctet <= 31) return true;
    }
  }
  if (
    clean === "::1" ||
    clean === "::" ||
    clean.startsWith("fc") ||
    clean.startsWith("fd") ||
    clean.startsWith("fe80")
  ) {
    return true;
  }
  if (!allowCdnRanges) {
    if (CLOUDFLARE_IPV6_PREFIXES.some((prefix) => clean.startsWith(prefix))) {
      return true;
    }
    if (CLOUDFLARE_IPV4_CIDRS.some((cidr) => isInCidrV4(clean, cidr))) {
      return true;
    }
  }
  return false;
};

/**
 * Validate that an IP is a legitimate, public IPv4 or IPv6 string
 */
const isValidPublicIP = (ip: string | undefined, allowCdnRanges = false): boolean => {
  if (!ip) return false;
  // Strip IPv4-mapped IPv6 prefix, brackets from IPv6, and trailing port
  let clean = ip.trim().replace(/^::ffff:/i, "");
  if (clean.startsWith("[") && clean.includes("]")) {
    clean = clean.replace(/^\[/, "").replace(/\].*$/, "");
  } else if (clean.includes(":") && clean.split(":").length === 2 && !clean.includes("::")) {
    // IPv4 with port (e.g. 103.145.240.15:443)
    clean = clean.replace(/:\d+$/, "");
  }
  
  const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
  const isIPv4 = ipv4Regex.test(clean);
  const isIPv6 = clean.includes(":") && clean.length >= 2 && clean.length <= 45;

  if (!isIPv4 && !isIPv6) return false;
  return !isPrivateOrReservedIP(clean, allowCdnRanges);
};

/**
 * Clean and normalize a valid public IP string for Meta CAPI
 */
const sanitizePublicIP = (ip: string): string => {
  let clean = ip.trim().replace(/^::ffff:/i, "");
  if (clean.startsWith("[") && clean.includes("]")) {
    clean = clean.replace(/^\[/, "").replace(/\].*$/, "");
  } else if (clean.includes(":") && clean.split(":").length === 2 && !clean.includes("::")) {
    clean = clean.replace(/:\d+$/, "");
  }
  return clean;
};

/**
 * Extract the true client public IP in a Cloudflare / Reverse-Proxy architecture
 */
const extractClientIP = (req: Request, fallbackCandidate?: string): string | undefined => {
  // 1. Cloudflare raw visitor IP (highest priority; allow CDN ranges since CF-Connecting-IP
  // legitimately holds visitor IPs for Cloudflare WARP / Zero Trust / Private Relay users)
  const cfConnectingIp = req.headers.get("cf-connecting-ip")?.split(",")[0]?.trim();
  if (cfConnectingIp && isValidPublicIP(cfConnectingIp, true)) {
    return sanitizePublicIP(cfConnectingIp);
  }

  // 2. Akamai / Cloudflare Enterprise (also an edge-populated true visitor IP header)
  const trueClientIp = req.headers.get("true-client-ip")?.split(",")[0]?.trim();
  if (trueClientIp && isValidPublicIP(trueClientIp, true)) {
    return sanitizePublicIP(trueClientIp);
  }

  // 3. X-Real-IP (populated by Nginx with real client IP)
  const xRealIp = req.headers.get("x-real-ip")?.trim();
  if (xRealIp && isValidPublicIP(xRealIp)) {
    return sanitizePublicIP(xRealIp);
  }

  // 4. X-Forwarded-For (comma-separated chain: client, proxy1, proxy2...)
  const xForwardedFor = req.headers.get("x-forwarded-for");
  if (xForwardedFor) {
    const ips = xForwardedFor.split(",").map((p) => p.trim());
    for (const rawIp of ips) {
      if (isValidPublicIP(rawIp)) {
        return sanitizePublicIP(rawIp);
      }
    }
  }

  // 5. X-Client-IP
  const xClientIp = req.headers.get("x-client-ip")?.trim();
  if (xClientIp && isValidPublicIP(xClientIp)) {
    return sanitizePublicIP(xClientIp);
  }

  // 6. Optional explicit client hint (validated)
  if (fallbackCandidate && isValidPublicIP(fallbackCandidate)) {
    return sanitizePublicIP(fallbackCandidate);
  }

  // Meta strictly rejects dummy/placeholder IPs (e.g. 0.0.0.0 or 1.2.3.4).
  // Return undefined so the parameter is cleanly omitted from user_data when absent.
  return undefined;
};

export async function POST(req: Request) {
  try {
    // 1. Fetch dynamic credentials from Django Backend
    let PIXEL_ID = process.env.NEXT_PUBLIC_FB_PIXEL_ID || "1764455794927154";
    let ACCESS_TOKEN = process.env.FB_CAPI_ACCESS_TOKEN || "EAARa5vP9uQgBRnv7be9OjfT2xmNKJQZCDUInk1oS6w4ZCt3ZBrMyAu0JnwjP3Ts5OIdlfr3t4wPbVVomE5yZA52HdORaB1dJUeZBL1ZBjYU1OIoCZCrWZAJsrZAvHRX0NdDJEBs0D0uhjvn1nbqP9XncePtfxIroIsmoVDd7jovHiB32CQdP6tZCDutkk8UZCwGkWg9UQZDZD";

    try {
      const settingsRes = await fetch(
        `${process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/v1/core/settings/tracking_pixels`,
        { next: { revalidate: 60 } }
      );
      if (settingsRes.ok) {
        const data = await settingsRes.json();
        if (data?.value?.fb_pixel) PIXEL_ID = data.value.fb_pixel;
        if (data?.value?.fb_capi_token) ACCESS_TOKEN = data.value.fb_capi_token;
      }
    } catch {
      console.warn("Could not fetch CAPI credentials from backend, using env fallback.");
    }

    if (!PIXEL_ID || !ACCESS_TOKEN) {
      // Return 200 OK so we don't pollute the browser console with 500 errors when CAPI is just disabled/not configured
      return NextResponse.json({ message: "CAPI disabled (no credentials)" }, { status: 200 });
    }

    const body = await req.json();
    const { eventName, eventData, userData, eventId, eventSourceUrl } = body;

    // 2. Extract cookies for FB deduplication / matching
    const cookieStore = cookies();
    let fbp = userData?.fbp || cookieStore.get("_fbp")?.value;
    let fbc = userData?.fbc || cookieStore.get("_fbc")?.value;
    let external_id = userData?.external_id || cookieStore.get("poshplex_external_id")?.value;

    const newCookies: { name: string; value: string; maxAge: number }[] = [];
    const timestamp = Math.floor(Date.now() / 1000);

    // Fallback: Generate valid _fbp if missing (format: fb.1.${timestamp}.${random})
    if (!fbp) {
      const random = Math.floor(1000000000 + Math.random() * 9000000000);
      fbp = `fb.1.${Date.now()}.${random}`;
      newCookies.push({ name: "_fbp", value: fbp, maxAge: 31536000 });
    }

    // Fallback: Extract fbclid from eventSourceUrl or Referer header to construct valid _fbc
    if (!fbc) {
      let fbclidFromUrl: string | null = null;
      if (eventSourceUrl) {
        try {
          const parsedUrl = new URL(eventSourceUrl);
          fbclidFromUrl = parsedUrl.searchParams.get("fbclid");
        } catch {}
      }
      if (!fbclidFromUrl) {
        const referer = req.headers.get("referer");
        if (referer) {
          try {
            const parsedRef = new URL(referer);
            fbclidFromUrl = parsedRef.searchParams.get("fbclid");
          } catch {}
        }
      }
      if (fbclidFromUrl) {
        // Meta requires creation time in milliseconds (13 digits)
        fbc = `fb.1.${Date.now()}.${fbclidFromUrl}`;
        newCookies.push({ name: "_fbc", value: fbc, maxAge: 7776000 });
      }
    }

    // Clean and validate fbc format: must start with fb.1.
    if (fbc && !fbc.startsWith("fb.")) {
      fbc = `fb.1.${Date.now()}.${fbc}`;
      newCookies.push({ name: "_fbc", value: fbc, maxAge: 7776000 });
    }

    // Fallback: Generate persistent external_id if missing
    if (!external_id) {
      external_id = `ext_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
      newCookies.push({ name: "poshplex_external_id", value: external_id, maxAge: 31536000 });
    }

    // 3. Get validated client IP and User Agent
    const clientIp = extractClientIP(req, userData?.client_ip_address);
    const userAgent = req.headers.get("user-agent")?.trim() || userData?.client_user_agent || undefined;

    // 4. Smart Name Resolution (Fixes Surname missing issue for single & multi-part names)
    let rawFn = userData?.fn;
    let rawLn = userData?.ln;
    if (rawFn && !rawLn) {
      const split = splitFullNameServer(rawFn);
      rawFn = split.fn;
      rawLn = split.ln || rawFn;
    } else if (!rawFn && rawLn) {
      rawFn = rawLn;
    } else if (rawFn && rawLn && rawLn.trim() === "") {
      rawLn = rawFn;
    }

    // 5. GeoIP & Location Resolution (Guarantees 100% Postcode & City/Region)
    const cfCountry = req.headers.get("cf-ipcountry")?.trim().toLowerCase();
    const resolvedCountry = (userData?.country || cfCountry || "bd").toLowerCase();

    const cfCity = req.headers.get("cf-ipcity")?.trim().toLowerCase();
    const resolvedCity = userData?.ct || cfCity || (resolvedCountry === "bd" ? "dhaka" : undefined);

    const cfRegion = req.headers.get("cf-region")?.trim().toLowerCase();
    const resolvedState = userData?.st || cfRegion || (resolvedCountry === "bd" ? "dhaka" : undefined);

    const cfPostal = req.headers.get("cf-postal-code")?.trim();
    let resolvedZip = userData?.zp || cfPostal;
    if (!resolvedZip && resolvedCountry === "bd") {
      resolvedZip = resolveBangladeshZipServer(resolvedState || resolvedCity);
    }
    if (!resolvedZip && resolvedCountry === "bd") {
      resolvedZip = "1200";
    }

    // 6. Infer gender and normalize date of birth for optimal EMQ
    let resolvedGender = userData?.ge;
    if (!resolvedGender || (resolvedGender !== "m" && resolvedGender !== "f")) {
      resolvedGender = inferGenderFromNameServer(rawFn || rawLn);
    }

    let resolvedDob = userData?.db;
    if (resolvedDob) {
      resolvedDob = String(resolvedDob).replace(/\D/g, "");
      if (resolvedDob.length !== 8) resolvedDob = undefined;
    }

    // 7. Securely Hash Advanced Matching User Data strictly per Meta specs
    const hashedUserData: Record<string, string | undefined> = {
      client_ip_address: clientIp,
      client_user_agent: userAgent,
      fbp: fbp,
      fbc: fbc || undefined,
      country: hashData(resolvedCountry, "country"),
      ct: hashData(resolvedCity, "alpha"),
      st: hashData(resolvedState, "alpha"),
      zp: hashData(resolvedZip, "zip"),
      fn: hashData(rawFn, "alpha"),
      ln: hashData(rawLn, "alpha"),
      em: hashData(userData?.em),
      ph: hashData(userData?.ph, "phone"),
      ge: hashData(resolvedGender, "gender"),
      db: hashData(resolvedDob, "dob"),
      // Meta Events Manager explicitly specifies external_id as "Not hashed - no hash required"
      external_id: external_id,
    };

    // Remove undefined fields
    Object.keys(hashedUserData).forEach((key) => {
      if (hashedUserData[key] === undefined) {
        delete hashedUserData[key];
      }
    });

    // 8. Sanitize custom_data (guarantee valid currency and numeric value for commerce events)
    const commerceEvents = new Set(["Purchase", "InitiateCheckout", "AddToCart", "ViewContent"]);
    const sanitizedCustomData: Record<string, any> = eventData && typeof eventData === "object" ? { ...eventData } : {};
    Object.keys(sanitizedCustomData).forEach((key) => {
      if (sanitizedCustomData[key] === undefined || sanitizedCustomData[key] === null) {
        delete sanitizedCustomData[key];
      }
    });

    if (commerceEvents.has(eventName)) {
      const rawCurrency = typeof sanitizedCustomData.currency === "string" ? sanitizedCustomData.currency : "BDT";
      const cleanCurrency = rawCurrency.replace(/[^a-zA-Z]/g, "").toUpperCase().slice(0, 3);
      sanitizedCustomData.currency = cleanCurrency.length === 3 ? cleanCurrency : "BDT";

      let derivedTotal = 0;
      if (Array.isArray(sanitizedCustomData.contents)) {
        sanitizedCustomData.contents = sanitizedCustomData.contents.map((item: any) => {
          const qty = Math.max(1, Number(item?.quantity) || 1);
          const price = Math.max(0, Number(item?.item_price) || 0);
          derivedTotal += qty * price;
          return {
            ...item,
            quantity: qty,
            item_price: Number(price.toFixed(2)),
          };
        });
      }

      let numericVal = Number(sanitizedCustomData.value);
      if (!Number.isFinite(numericVal) || numericVal <= 0) {
        numericVal = derivedTotal;
      }
      sanitizedCustomData.value = Number.isFinite(numericVal)
        ? Number(Math.max(0, numericVal).toFixed(2))
        : 0;

      // Meta Conversions API requires Purchase value > 0
      if (eventName === "Purchase" && sanitizedCustomData.value <= 0) {
        return NextResponse.json(
          { skipped: true, reason: "Purchase event skipped: value must be greater than 0" },
          { status: 200 }
        );
      }
    }

    const payload = {
      data: [
        {
          event_name: eventName,
          event_time: timestamp,
          action_source: "website",
          event_id: eventId,
          event_source_url: eventSourceUrl,
          user_data: hashedUserData,
          custom_data: sanitizedCustomData,
        },
      ],
    };

    // 5. Delay PageView by ~2.5s for optimal browser deduplication
    if (eventName === "PageView") {
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }

    // 6. Dispatch to Facebook Graph API (IPv4-first DNS, 8s timeout, 1 retry on transient failures)
    const fbRes = await dispatchToMetaCapi(
      `https://graph.facebook.com/v21.0/${PIXEL_ID}/events?access_token=${ACCESS_TOKEN}`,
      JSON.stringify(payload)
    );

    const fbData = await fbRes.json();
    const response = NextResponse.json(fbData, { status: fbRes.status });

    // Set any newly created cookies so future requests persist them
    for (const c of newCookies) {
      response.cookies.set(c.name, c.value, {
        path: "/",
        maxAge: c.maxAge,
        sameSite: "lax",
        httpOnly: false,
      });
    }

    return response;
  } catch (error) {
    console.error("Facebook CAPI Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

