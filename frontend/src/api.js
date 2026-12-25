import { API_BASE_URL } from "./config";

async function parseResponse(res) {
  let data = null;
  try {
    data = await res.json();
  } catch {
    throw new Error(`Server returned HTTP ${res.status} with non-JSON body.`);
  }
  if (!res.ok) {
    throw new Error(data?.detail || `Request failed (HTTP ${res.status})`);
  }
  return data;
}

export async function fetchRewardsConfig() {
  const res = await fetch(`${API_BASE_URL}/rewards/config`);
  return parseResponse(res);
}

export async function fetchCrops() {
  const res = await fetch(`${API_BASE_URL}/crops`);
  return parseResponse(res);
}

export async function fetchProducts({ crop = "", type = "" } = {}) {
  const params = new URLSearchParams();
  if (crop) params.append("crop", crop);
  if (type) params.append("type", type);
  const query = params.toString();
  const url = query ? `${API_BASE_URL}/products?${query}` : `${API_BASE_URL}/products`;
  const res = await fetch(url);
  return parseResponse(res);
}

export async function predictDisease(cropType, asset, userId = "") {
  if (!asset?.uri) {
    throw new Error("No image URI found. Please pick the photo again.");
  }

  return new Promise((resolve, reject) => {
    const formData = new FormData();
    const rawUri = asset.uri;
    const rawName = asset.fileName || rawUri.split("/").pop() || "leaf.jpg";
    const isPng =
      rawName.toLowerCase().endsWith(".png") || asset.mimeType === "image/png";
    const fileName = /\.(jpe?g|png|webp)$/i.test(rawName)
      ? rawName
      : `${rawName}.${isPng ? "png" : "jpg"}`;

    formData.append("crop_type", String(cropType));
    if (userId) {
      formData.append("user_id", String(userId));
    }
    formData.append("file", {
      uri: rawUri,
      name: fileName,
      type: asset.mimeType || (isPng ? "image/png" : "image/jpeg"),
    });

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}/predict/`);
    xhr.timeout = 30000;

    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        reject(new Error(`Server returned HTTP ${xhr.status} with non-JSON body.`));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        reject(new Error(data?.detail || `Request failed (HTTP ${xhr.status})`));
      }
    };

    xhr.onerror = () => {
      reject(new Error(`Network error reaching ${API_BASE_URL}/predict/`));
    };

    xhr.ontimeout = () => {
      reject(new Error("Upload timed out. Check Wi-Fi and that FastAPI is running."));
    };

    xhr.send(formData);
  });
}

export async function fetchProfiles() {
  const res = await fetch(`${API_BASE_URL}/profiles`);
  return parseResponse(res);
}

export async function fetchProfile(userId) {
  const res = await fetch(`${API_BASE_URL}/profiles/${encodeURIComponent(userId)}`);
  return parseResponse(res);
}

export async function createProfile(payload) {
  const res = await fetch(`${API_BASE_URL}/profiles`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseResponse(res);
}

export async function updateProfile(userId, payload) {
  const res = await fetch(`${API_BASE_URL}/profiles/${encodeURIComponent(userId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseResponse(res);
}

export async function loginProfileByPhone(phone) {
  const res = await fetch(`${API_BASE_URL}/profiles/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone }),
  });
  return parseResponse(res);
}

export async function fetchScanHistory(userId) {
  const res = await fetch(`${API_BASE_URL}/profiles/${encodeURIComponent(userId)}/scans`);
  return parseResponse(res);
}

export async function deleteScanRecord(userId, scanId) {
  const res = await fetch(
    `${API_BASE_URL}/profiles/${encodeURIComponent(userId)}/scans/${encodeURIComponent(scanId)}`,
    { method: "DELETE" }
  );
  return parseResponse(res);
}

export async function createOrder({
  items,
  customerName,
  phone,
  cropType,
  userId = "",
  coinsToRedeem = 0,
}) {
  const res = await fetch(`${API_BASE_URL}/orders/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items,
      customer_name: customerName || "Farmer",
      phone: phone || "",
      crop_type: cropType || "",
      user_id: userId || "",
      coins_to_redeem: coinsToRedeem || 0,
    }),
  });
  return parseResponse(res);
}

export async function confirmSandboxPayment(orderId) {
  const res = await fetch(`${API_BASE_URL}/orders/${encodeURIComponent(orderId)}/pay-sandbox`, {
    method: "POST",
  });
  return parseResponse(res);
}

export async function cancelOrder(orderId) {
  const res = await fetch(`${API_BASE_URL}/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST",
  });
  return parseResponse(res);
}

export async function fetchOrders(userId = "") {
  const url = userId
    ? `${API_BASE_URL}/orders?user_id=${encodeURIComponent(userId)}`
    : `${API_BASE_URL}/orders`;
  const res = await fetch(url);
  return parseResponse(res);
}