import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import {
  confirmSandboxPayment,
  createOrder,
  fetchCrops,
  fetchOrders,
  fetchProducts,
  predictDisease,
} from "./src/api";
import { API_BASE_URL } from "./src/config";

const STATUS_TOP_PAD = Platform.OS === "android" ? StatusBar.currentHeight || 0 : 0;

function formatPercent(val) {
  return `${(Number(val || 0) * 100).toFixed(1)}%`;
}

export default function App() {
  const [screen, setScreen] = useState("crops"); // crops | scan | diagnosis | store | cart | orders
  const [crops, setCrops] = useState([]);
  const [selectedCrop, setSelectedCrop] = useState(null);
  const [loadingCrops, setLoadingCrops] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // Scanning & diagnosis state
  const [pickedAsset, setPickedAsset] = useState(null);
  const [predicting, setPredicting] = useState(false);
  const [result, setResult] = useState(null);

  // Storefront state
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [storeScope, setStoreScope] = useState("selected"); // selected | all
  const [organicOnly, setOrganicOnly] = useState(false);

  // Cart & sandbox checkout state
  const [cart, setCart] = useState({}); // { [productId]: { product, qty } }
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [placingOrder, setPlacingOrder] = useState(false);
  const [lastOrder, setLastOrder] = useState(null);
  const [payingOrderId, setPayingOrderId] = useState("");

  // Orders list
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const loadCrops = useCallback(async () => {
    setLoadingCrops(true);
    setErrorMsg("");
    try {
      const data = await fetchCrops();
      const list = data.crops || [];
      setCrops(list);
      setSelectedCrop((prev) => {
        if (prev) {
          const updated = list.find((c) => c.id === prev.id);
          if (updated) return updated;
        }
        return list.find((c) => c.model_ready) || list[0] || null;
      });
    } catch (err) {
      setErrorMsg(`Cannot reach ${API_BASE_URL} — ${err.message}`);
    } finally {
      setLoadingCrops(false);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const cropParam = storeScope === "selected" && selectedCrop ? selectedCrop.id : "";
      const typeParam = organicOnly ? "organic" : "";
      const data = await fetchProducts({ crop: cropParam, type: typeParam });
      setProducts(data.products || []);
    } catch (err) {
      Alert.alert("Store Error", err.message);
    } finally {
      setLoadingProducts(false);
    }
  }, [storeScope, selectedCrop, organicOnly]);

  const loadOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const data = await fetchOrders();
      setOrders(data.orders || []);
    } catch (err) {
      Alert.alert("Orders Error", err.message);
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    loadCrops();
  }, [loadCrops]);

  useEffect(() => {
    if (screen === "store") {
      loadProducts();
    } else if (screen === "orders") {
      loadOrders();
    }
  }, [screen, loadProducts, loadOrders]);

  const cartItems = useMemo(() => Object.values(cart), [cart]);
  const cartCount = useMemo(
    () => cartItems.reduce((sum, entry) => sum + entry.qty, 0),
    [cartItems]
  );
  const cartTotal = useMemo(
    () => cartItems.reduce((sum, entry) => sum + Number(entry.product.price_inr) * entry.qty, 0),
    [cartItems]
  );

  function addToCart(product) {
    setCart((prev) => {
      const existing = prev[product.id];
      return {
        ...prev,
        [product.id]: { product, qty: existing ? existing.qty + 1 : 1 },
      };
    });
  }

  function updateQty(productId, delta) {
    setCart((prev) => {
      const existing = prev[productId];
      if (!existing) return prev;
      const nextQty = existing.qty + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: { ...existing, qty: nextQty } };
    });
  }

  async function pickImage(useCamera) {
    try {
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!perm.granted) {
        Alert.alert(
          "Permission Needed",
          useCamera ? "Allow camera access to scan leaves." : "Allow photo library access to pick a leaf photo."
        );
        return;
      }

      // On older Expo SDKs (<52), switch `mediaTypes: ["images"]` to `ImagePicker.MediaTypeOptions.Images`
      const options = {
        mediaTypes: ["images"],
        quality: 0.8,
        allowsEditing: false,
      };
      const picked = useCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);

      if (!picked.canceled && picked.assets && picked.assets.length > 0) {
        setPickedAsset(picked.assets[0]);
        setResult(null);
      }
    } catch (err) {
      Alert.alert("Image Error", err.message);
    }
  }

  async function runDiagnosis() {
    if (!selectedCrop) {
      Alert.alert("Select a Crop", "Choose your crop first.");
      setScreen("crops");
      return;
    }
    if (!selectedCrop.model_ready) {
      Alert.alert("Model Not Ready", `Trained weights for ${selectedCrop.name} are not deployed yet.`);
      return;
    }
    if (!pickedAsset) {
      Alert.alert("No Photo", "Take a photo or choose one from your gallery first.");
      return;
    }

    setPredicting(true);
    try {
      const data = await predictDisease(selectedCrop.id, pickedAsset);
      setResult(data);
      setScreen("diagnosis");
    } catch (err) {
      Alert.alert("Diagnosis Failed", err.message);
    } finally {
      setPredicting(false);
    }
  }

  async function handleCheckout() {
    if (cartItems.length === 0) return;
    setPlacingOrder(true);
    try {
      const data = await createOrder({
        items: cartItems.map((entry) => ({ product_id: entry.product.id, qty: entry.qty })),
        customerName,
        phone,
        cropType: selectedCrop?.id || "",
      });
      setLastOrder(data.order);
      setCart({});
      loadOrders();
    } catch (err) {
      Alert.alert("Checkout Error", err.message);
    } finally {
      setPlacingOrder(false);
    }
  }

  async function handleSandboxPay(orderId) {
    setPayingOrderId(orderId);
    try {
      const data = await confirmSandboxPayment(orderId);
      if (lastOrder?.order_id === orderId) {
        setLastOrder(data.order);
      }
      setOrders((prev) => prev.map((o) => (o.order_id === orderId ? data.order : o)));
      Alert.alert("Sandbox Paid", `Order ${orderId} marked PAID_SANDBOX.`);
    } catch (err) {
      Alert.alert("Payment Error", err.message);
    } finally {
      setPayingOrderId("");
    }
  }

  function renderProductCard(product) {
    const isOrganic = product.type === "organic";
    const inCartQty = cart[product.id]?.qty || 0;
    return (
      <View key={product.id} style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.productTitle}>{product.name}</Text>
          <View style={[styles.badge, isOrganic ? styles.organicBadge : styles.chemBadge]}>
            <Text style={[styles.badgeText, isOrganic ? styles.organicText : styles.chemText]}>
              {isOrganic ? "ORGANIC" : "CHEMICAL"}
            </Text>
          </View>
        </View>
        {product.disease_name ? (
          <Text style={styles.metaText}>
            {product.crop_name} • {product.disease_name}
          </Text>
        ) : null}
        <Text style={styles.dosageText}>Dosage: {product.dosage}</Text>
        <Text style={styles.metaText}>Vendor: {product.vendor}</Text>
        <View style={[styles.rowBetween, { marginTop: 10 }]}>
          <Text style={styles.priceText}>₹{product.price_inr}</Text>
          <TouchableOpacity style={styles.primaryBtnSmall} onPress={() => addToCart(product)}>
            <Text style={styles.primaryBtnText}>
              {inCartQty > 0 ? `Add (+1) • ${inCartQty}` : "Add to Cart"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  function renderCrops() {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Select Your Crop</Text>
        <Text style={styles.subtitle}>
          Your photo is routed specifically to the AI model trained for the crop you select.
        </Text>

        {errorMsg ? (
          <View style={styles.warnBox}>
            <Text style={styles.warnTitle}>Backend Connection Issue</Text>
            <Text style={styles.warnText}>{errorMsg}</Text>
          </View>
        ) : null}

        {loadingCrops ? <ActivityIndicator size="large" color="#1B4332" style={{ marginVertical: 24 }} /> : null}

        {crops.map((crop) => {
          const isSelected = selectedCrop?.id === crop.id;
          return (
            <TouchableOpacity
              key={crop.id}
              style={[styles.card, isSelected && styles.selectedCard]}
              onPress={() => {
                setSelectedCrop(crop);
                setResult(null);
              }}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{crop.name}</Text>
                <View style={[styles.badge, crop.model_ready ? styles.readyBadge : styles.pendingBadge]}>
                  <Text style={[styles.badgeText, crop.model_ready ? styles.readyText : styles.pendingText]}>
                    {crop.model_ready ? "MODEL READY" : "TRAINING"}
                  </Text>
                </View>
              </View>
              <Text style={styles.metaText}>
                {crop.product_count} catalog remed{crop.product_count === 1 ? "y" : "ies"}
              </Text>
              <View style={[styles.rowGap, { marginTop: 12 }]}>
                <TouchableOpacity
                  style={[styles.primaryBtnSmall, !crop.model_ready && styles.disabledBtn]}
                  onPress={() => {
                    setSelectedCrop(crop);
                    setScreen("scan");
                  }}
                >
                  <Text style={styles.primaryBtnText}>Scan Leaf</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.secondaryBtnSmall}
                  onPress={() => {
                    setSelectedCrop(crop);
                    setStoreScope("selected");
                    setScreen("store");
                  }}
                >
                  <Text style={styles.secondaryBtnText}>Browse Remedies</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          );
        })}

        <TouchableOpacity style={styles.outlineBtn} onPress={loadCrops}>
          <Text style={styles.outlineBtnText}>Refresh Model Status</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  function renderScan() {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Scan {selectedCrop?.name || "Plant"}</Text>
        <Text style={styles.subtitle}>
          Capture a clear close-up of a single affected leaf or pod in good daylight.
        </Text>

        {selectedCrop && !selectedCrop.model_ready ? (
          <View style={styles.warnBox}>
            <Text style={styles.warnTitle}>{selectedCrop.name} Model Pending</Text>
            <Text style={styles.warnText}>
              Finish training {selectedCrop.id}_model.pt and tap Refresh on the Crops tab before scanning.
            </Text>
          </View>
        ) : null}

        <View style={styles.previewBox}>
          {pickedAsset ? (
            <Image source={{ uri: pickedAsset.uri }} style={styles.previewImage} resizeMode="cover" />
          ) : (
            <Text style={styles.placeholderText}>No photo selected yet</Text>
          )}
        </View>

        <View style={styles.rowGap}>
          <TouchableOpacity style={[styles.secondaryBtn, { flex: 1 }]} onPress={() => pickImage(true)}>
            <Text style={styles.secondaryBtnText}>Take Photo</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.secondaryBtn, { flex: 1 }]} onPress={() => pickImage(false)}>
            <Text style={styles.secondaryBtnText}>Gallery</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[
            styles.primaryBtn,
            (!pickedAsset || !selectedCrop?.model_ready || predicting) && styles.disabledBtn,
          ]}
          disabled={!pickedAsset || !selectedCrop?.model_ready || predicting}
          onPress={runDiagnosis}
        >
          {predicting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryBtnText}>Diagnose Disease</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    );
  }

  function renderDiagnosis() {
    if (!result) return renderScan();

    const isSuccess = result.status === "success";
    const treatment = result.treatment || {};
    const productsList = treatment.products || [];

    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Diagnosis Result</Text>

        {pickedAsset ? (
          <Image source={{ uri: pickedAsset.uri }} style={styles.resultThumb} resizeMode="cover" />
        ) : null}

        {!isSuccess ? (
          <View style={styles.warnBox}>
            <Text style={styles.warnTitle}>
              {result.status === "non_plant" ? "No Clear Plant Detected" : "Low Confidence Photo"}
            </Text>
            <Text style={styles.warnText}>{result.message}</Text>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.metaText}>Crop: {result.crop_name}</Text>
            <Text style={styles.diagnosisTitle}>{result.diagnosis.display_label}</Text>
            <Text style={styles.confidenceText}>
              Confidence: {formatPercent(result.diagnosis.confidence)}
            </Text>
            <View style={[styles.badge, styles.statusBadge, { alignSelf: "flex-start", marginTop: 8 }]}>
              <Text style={[styles.badgeText, { color: "#1B4332" }]}>
                {String(treatment.status || "unknown").replace("_", " ").toUpperCase()}
              </Text>
            </View>
            <Text style={styles.adviceText}>{treatment.advice}</Text>
          </View>
        )}

        {isSuccess && productsList.length > 0 ? (
          <View style={{ marginTop: 8 }}>
            <Text style={styles.subSectionTitle}>Recommended Remedies</Text>
            {productsList.map((p) =>
              renderProductCard({
                ...p,
                crop_name: result.crop_name,
                disease_name: result.diagnosis.display_label,
              })
            )}
          </View>
        ) : null}

        {isSuccess && productsList.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.metaText}>
              No marketplace product linked for this result. Follow the management advice above or consult your local Krishi Bhavan.
            </Text>
          </View>
        ) : null}

        {result.top_predictions?.length ? (
          <View style={styles.card}>
            <Text style={styles.subSectionTitle}>Top Model Probabilities</Text>
            {result.top_predictions.map((item) => (
              <View key={item.label} style={[styles.rowBetween, { marginTop: 4 }]}>
                <Text style={styles.metaText}>{item.display_label}</Text>
                <Text style={styles.metaBold}>{formatPercent(item.confidence)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.rowGap}>
          <TouchableOpacity style={[styles.secondaryBtn, { flex: 1 }]} onPress={() => setScreen("scan")}>
            <Text style={styles.secondaryBtnText}>Scan Again</Text>
          </TouchableOpacity>
          {cartCount > 0 ? (
            <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={() => setScreen("cart")}>
              <Text style={styles.primaryBtnText}>Go to Cart ({cartCount})</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    );
  }

  function renderStore() {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Remedy Marketplace</Text>
        <View style={[styles.rowGap, { marginBottom: 12, flexWrap: "wrap" }]}>
          <TouchableOpacity
            style={[styles.chip, storeScope === "selected" && styles.chipActive]}
            onPress={() => setStoreScope("selected")}
          >
            <Text style={[styles.chipText, storeScope === "selected" && styles.chipTextActive]}>
              {selectedCrop ? selectedCrop.name : "Selected Crop"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, storeScope === "all" && styles.chipActive]}
            onPress={() => setStoreScope("all")}
          >
            <Text style={[styles.chipText, storeScope === "all" && styles.chipTextActive]}>
              All Crops
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, organicOnly && styles.chipActive]}
            onPress={() => setOrganicOnly((v) => !v)}
          >
            <Text style={[styles.chipText, organicOnly && styles.chipTextActive]}>
              Organic Only
            </Text>
          </TouchableOpacity>
        </View>

        {loadingProducts ? <ActivityIndicator size="large" color="#1B4332" style={{ marginVertical: 20 }} /> : null}

        {!loadingProducts && products.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.metaText}>No matching products for this filter yet.</Text>
          </View>
        ) : null}

        {products.map(renderProductCard)}
      </ScrollView>
    );
  }

  function renderCart() {
    return (
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.sectionTitle}>Cart & UPI Checkout (Sandbox)</Text>

        {lastOrder && cartItems.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Order Created: {lastOrder.order_id}</Text>
            <Text style={styles.metaText}>Status: {lastOrder.payment_status}</Text>
            <Text style={styles.priceText}>Total: ₹{lastOrder.total_inr}</Text>
            <Text style={[styles.metaText, { marginTop: 6 }]}>
              Demo sandbox mode — no real money is charged.
            </Text>
            {lastOrder.payment_status === "PENDING_SANDBOX" ? (
              <TouchableOpacity
                style={styles.primaryBtn}
                disabled={payingOrderId === lastOrder.order_id}
                onPress={() => handleSandboxPay(lastOrder.order_id)}
              >
                <Text style={styles.primaryBtnText}>
                  {payingOrderId === lastOrder.order_id ? "Confirming..." : "Simulate GPay / PhonePe Paid"}
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity style={styles.outlineBtn} onPress={() => setScreen("orders")}>
              <Text style={styles.outlineBtnText}>View All Orders</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {cartItems.length === 0 && !lastOrder ? (
          <View style={styles.card}>
            <Text style={styles.metaText}>Your cart is empty. Scan a leaf or browse the Store tab.</Text>
          </View>
        ) : null}

        {cartItems.map(({ product, qty }) => (
          <View key={product.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.productTitle}>{product.name}</Text>
                <Text style={styles.metaText}>₹{product.price_inr} each</Text>
              </View>
              <View style={styles.qtyBox}>
                <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(product.id, -1)}>
                  <Text style={styles.qtyText}>-</Text>
                </TouchableOpacity>
                <Text style={styles.qtyNum}>{qty}</Text>
                <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(product.id, 1)}>
                  <Text style={styles.qtyText}>+</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ))}

        {cartItems.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.subSectionTitle}>Buyer Details (Sandbox)</Text>
            <TextInput
              style={styles.input}
              placeholder="Farmer Name"
              value={customerName}
              onChangeText={setCustomerName}
            />
            <TextInput
              style={styles.input}
              placeholder="Phone (optional)"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />
            <View style={[styles.rowBetween, { marginTop: 8 }]}>
              <Text style={styles.cardTitle}>Estimated Total</Text>
              <Text style={styles.priceText}>₹{cartTotal}</Text>
            </View>
            <Text style={styles.metaText}>
              Final total is recalculated server-side from catalog.json.
            </Text>
            <TouchableOpacity style={styles.primaryBtn} disabled={placingOrder} onPress={handleCheckout}>
              {placingOrder ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Place Order (UPI Sandbox)</Text>
              )}
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>
    );
  }

  function renderOrders() {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>Orders</Text>
          <TouchableOpacity onPress={loadOrders}>
            <Text style={styles.linkText}>Refresh</Text>
          </TouchableOpacity>
        </View>
        {loadingOrders ? <ActivityIndicator size="large" color="#1B4332" style={{ marginVertical: 20 }} /> : null}
        {!loadingOrders && orders.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.metaText}>No sandbox orders placed yet.</Text>
          </View>
        ) : null}
        {orders.map((order) => (
          <View key={order.order_id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.productTitle}>{order.order_id}</Text>
              <View
                style={[
                  styles.badge,
                  order.payment_status === "PAID_SANDBOX" ? styles.readyBadge : styles.pendingBadge,
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    order.payment_status === "PAID_SANDBOX" ? styles.readyText : styles.pendingText,
                  ]}
                >
                  {order.payment_status}
                </Text>
              </View>
            </View>
            <Text style={styles.metaText}>
              {order.customer_name} • {order.items?.length || 0} item(s) • ₹{order.total_inr}
            </Text>
            {order.payment_status === "PENDING_SANDBOX" ? (
              <TouchableOpacity
                style={[styles.primaryBtnSmall, { marginTop: 10, alignSelf: "flex-start" }]}
                onPress={() => handleSandboxPay(order.order_id)}
              >
                <Text style={styles.primaryBtnText}>Mark Paid (Sandbox)</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ))}
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#1B4332" />
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>Cacao Guard</Text>
          <Text style={styles.brandSub}>
            Crop: {selectedCrop ? selectedCrop.name : "None selected"}
          </Text>
        </View>
        <TouchableOpacity style={styles.cartHeaderBtn} onPress={() => setScreen("cart")}>
          <Text style={styles.cartHeaderText}>Cart ({cartCount})</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.body}>
        {screen === "crops" && renderCrops()}
        {screen === "scan" && renderScan()}
        {screen === "diagnosis" && renderDiagnosis()}
        {screen === "store" && renderStore()}
        {screen === "cart" && renderCart()}
        {screen === "orders" && renderOrders()}
      </View>

      <View style={styles.tabBar}>
        {[
          { key: "crops", label: "Crops" },
          { key: "scan", label: "Scan" },
          { key: "store", label: "Store" },
          { key: "orders", label: "Orders" },
        ].map((tab) => {
          const active = screen === tab.key || (tab.key === "scan" && screen === "diagnosis");
          return (
            <TouchableOpacity key={tab.key} style={styles.tabItem} onPress={() => setScreen(tab.key)}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#1B4332" },
  header: {
    paddingTop: STATUS_TOP_PAD + 12,
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: "#1B4332",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  brand: { color: "#FFFFFF", fontSize: 20, fontWeight: "700" },
  brandSub: { color: "#D8F3DC", fontSize: 12, marginTop: 2 },
  cartHeaderBtn: {
    backgroundColor: "#2D6A4F",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  cartHeaderText: { color: "#FFFFFF", fontWeight: "600", fontSize: 13 },
  body: { flex: 1, backgroundColor: "#F6F8F5" },
  content: { padding: 16, paddingBottom: 32 },
  sectionTitle: { fontSize: 22, fontWeight: "700", color: "#1B4332", marginBottom: 4 },
  subSectionTitle: { fontSize: 16, fontWeight: "700", color: "#1B4332", marginBottom: 8 },
  subtitle: { fontSize: 13, color: "#4B5563", marginBottom: 14 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  selectedCard: { borderColor: "#2D6A4F", borderWidth: 2 },
  cardTitle: { fontSize: 17, fontWeight: "700", color: "#111827" },
  productTitle: { fontSize: 15, fontWeight: "700", color: "#111827", flexShrink: 1, marginRight: 8 },
  diagnosisTitle: { fontSize: 22, fontWeight: "700", color: "#1B4332", marginTop: 4 },
  confidenceText: { fontSize: 14, fontWeight: "600", color: "#2D6A4F", marginTop: 2 },
  adviceText: { fontSize: 14, color: "#374151", marginTop: 10, lineHeight: 20 },
  dosageText: { fontSize: 13, color: "#1F2937", marginTop: 6, fontWeight: "500" },
  metaText: { fontSize: 13, color: "#4B5563", marginTop: 2 },
  metaBold: { fontSize: 13, color: "#111827", fontWeight: "700" },
  priceText: { fontSize: 18, fontWeight: "700", color: "#1B4332" },
  linkText: { color: "#2D6A4F", fontWeight: "700", fontSize: 14 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rowGap: { flexDirection: "row", gap: 10, alignItems: "center" },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: "700" },
  readyBadge: { backgroundColor: "#D8F3DC" },
  readyText: { color: "#1B4332" },
  pendingBadge: { backgroundColor: "#FEF3C7" },
  pendingText: { color: "#92400E" },
  organicBadge: { backgroundColor: "#DCFCE7" },
  organicText: { color: "#166534" },
  chemBadge: { backgroundColor: "#E0E7FF" },
  chemText: { color: "#3730A3" },
  statusBadge: { backgroundColor: "#D8F3DC" },
  warnBox: {
    backgroundColor: "#FFFBEB",
    borderColor: "#F59E0B",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  warnTitle: { fontSize: 14, fontWeight: "700", color: "#92400E", marginBottom: 4 },
  warnText: { fontSize: 13, color: "#78350F" },
  previewBox: {
    height: 260,
    backgroundColor: "#E5E7EB",
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
    marginBottom: 14,
  },
  previewImage: { width: "100%", height: "100%" },
  resultThumb: { width: "100%", height: 180, borderRadius: 12, marginBottom: 12 },
  placeholderText: { color: "#6B7280", fontSize: 14 },
  primaryBtn: {
    backgroundColor: "#1B4332",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 12,
  },
  primaryBtnSmall: {
    backgroundColor: "#1B4332",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  secondaryBtn: {
    backgroundColor: "#D8F3DC",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  secondaryBtnSmall: {
    backgroundColor: "#D8F3DC",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  secondaryBtnText: { color: "#1B4332", fontWeight: "700", fontSize: 14 },
  outlineBtn: {
    borderWidth: 1,
    borderColor: "#1B4332",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 8,
  },
  outlineBtnText: { color: "#1B4332", fontWeight: "700", fontSize: 14 },
  disabledBtn: { opacity: 0.45 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: "#E5E7EB",
  },
  chipActive: { backgroundColor: "#1B4332" },
  chipText: { fontSize: 12, fontWeight: "600", color: "#374151" },
  chipTextActive: { color: "#FFFFFF" },
  qtyBox: { flexDirection: "row", alignItems: "center", gap: 8 },
  qtyBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: "#D8F3DC",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyText: { fontSize: 16, fontWeight: "700", color: "#1B4332" },
  qtyNum: { fontSize: 15, fontWeight: "700", minWidth: 18, textAlign: "center" },
  input: {
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    backgroundColor: "#FFFFFF",
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
    paddingVertical: 10,
  },
  tabItem: { flex: 1, alignItems: "center", paddingVertical: 4 },
  tabText: { fontSize: 13, fontWeight: "600", color: "#6B7280" },
  tabTextActive: { color: "#1B4332", fontWeight: "700" },
});