import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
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
import * as Speech from "expo-speech";
import {
  cancelOrder,
  confirmSandboxPayment,
  createOrder,
  createProfile,
  deleteScanRecord,
  fetchCrops,
  fetchOrders,
  fetchProducts,
  fetchProfile,
  fetchProfiles,
  fetchRewardsConfig,
  fetchScanHistory,
  loginProfileByPhone,
  predictDisease,
  updateProfile,
} from "./src/api";
import { API_BASE_URL } from "./src/config";

const STATUS_TOP_PAD = Platform.OS === "android" ? StatusBar.currentHeight || 0 : 0;

const CROP_META = {
  banana: { icon: "🍌", tint: "#FEF3C7", accent: "#B45309", tagline: "Sigatoka • Panama • Cordana" },
  cocoa: { icon: "🍫", tint: "#FCE7F3", accent: "#9D174D", tagline: "Black Pod • Pod Borer" },
  black_pepper: { icon: "🌶️", tint: "#DCFCE7", accent: "#166534", tagline: "Blight • Slow Decline • Virus" },
  rubber: { icon: "🌿", tint: "#E0F2FE", accent: "#075985", tagline: "Powdery Mildew • Leaf Spots" },
};

const KERALA_DISTRICTS = [
  "Alappuzha",
  "Kottayam",
  "Pathanamthitta",
  "Idukki",
  "Wayanad",
  "Ernakulam",
  "Thrissur",
  "Kozhikode",
];

const DEFAULT_REWARDS = {
  coin_name: "Guard Coins",
  welcome_bonus: 50,
  earn_rate_percent: 10,
  coin_value_inr: 1,
  min_redeem_coins: 50,
};

const UI = {
  en: {
    tabHome: "Home",
    tabScan: "Scan",
    tabStore: "Store",
    tabOrders: "Orders",
    tabProfile: "Profile",
    scanLeaf: "Scan Leaf",
    chooseCrop: "Choose Your Crop",
    scannerTitle: "AI Leaf Scanner",
    analyzeBtn: "Analyze Disease Now",
    diagnosisReport: "Diagnosis Report",
    listen: "Listen",
    stop: "Stop",
    recommendedAction: "Recommended Action",
    prescribedRemedies: "Prescribed Remedies",
    dosage: "Dosage",
    vendor: "Vendor",
    addToCart: "Add to Cart",
    storeTitle: "Remedy Marketplace",
    searchPlaceholder: "Search medicine, disease, crop, vendor...",
    allCrops: "All Crops",
    organic: "Organic",
    buyWithCoins: "Buy w/ Coins",
    clearSearch: "Clear Search",
    scanHistory: "Scan History",
    recurringDiseases: "Recurring Diseases",
    noScans: "No saved scans yet. Scan a leaf while signed in to track recurring diseases.",
    savedToProfile: "Saved to scan history",
    guestScanHint: "Sign in on Profile to save scans & track recurring diseases",
    scanAgain: "Scan Again",
    checkout: "Checkout",
    noMlVoiceNote:
      "Malayalam voice isn't installed on this phone yet. Reading in English instead. (To add it: Settings → Text-to-speech → Google Speech Services → Install voice data → Malayalam.)",
    noMlTextNote:
      "Malayalam treatment text isn't filled in catalog.json for this disease yet. Reading in English instead.",
    viewRemedies: "Remedies",
  },
  ml: {
    tabHome: "ഹോം",
    tabScan: "സ്കാൻ",
    tabStore: "സ്റ്റോർ",
    tabOrders: "ഓർഡറുകൾ",
    tabProfile: "പ്രൊഫൈൽ",
    scanLeaf: "ഇല സ്കാൻ",
    chooseCrop: "വിള തിരഞ്ഞെടുക്കുക",
    scannerTitle: "AI ഇല സ്കാനർ",
    analyzeBtn: "രോഗം പരിശോധിക്കുക",
    diagnosisReport: "രോഗനിർണ്ണയ റിപ്പോർട്ട്",
    listen: "കേൾക്കുക",
    stop: "നിർത്തുക",
    recommendedAction: "നിർദ്ദേശിക്കുന്ന നടപടി",
    prescribedRemedies: "ശുപാർശ ചെയ്യുന്ന മരുന്നുകൾ",
    dosage: "അളവ്",
    vendor: "വിൽപ്പനക്കാരൻ",
    addToCart: "കാർട്ടിൽ ചേർക്കുക",
    storeTitle: "മരുന്ന് വിപണി",
    searchPlaceholder: "മരുന്ന്, രോഗം, വിള തിരയുക...",
    allCrops: "എല്ലാ വിളകളും",
    organic: "ജൈവം",
    buyWithCoins: "കോയിൻ",
    clearSearch: "തിരയൽ മാറ്റുക",
    scanHistory: "സ്കാൻ ചരിത്രം",
    recurringDiseases: "ആവർത്തിക്കുന്ന രോഗങ്ങൾ",
    noScans: "ഇതുവരെ സ്കാനുകൾ സേവ് ചെയ്തിട്ടില്ല. ആവർത്തിക്കുന്ന രോഗങ്ങൾ അറിയാൻ സൈൻ ഇൻ ചെയ്ത് സ്കാൻ ചെയ്യുക.",
    savedToProfile: "സ്കാൻ ചരിത്രത്തിൽ സേവ് ചെയ്തു",
    guestScanHint: "സ്കാനുകൾ സേവ് ചെയ്യാൻ പ്രൊഫൈലിൽ സൈൻ ഇൻ ചെയ്യുക",
    scanAgain: "വീണ്ടും സ്കാൻ",
    checkout: "ചെക്കൗട്ട്",
    noMlVoiceNote:
      "ഈ ഫോണിൽ മലയാളം വോയ്സ് ഇൻസ്റ്റാൾ ചെയ്തിട്ടില്ല. ഇംഗ്ലീഷിൽ വായിക്കുന്നു. (സെറ്റിംഗ്സ് → Text-to-speech → Google Speech Services → Install voice data → Malayalam.)",
    noMlTextNote:
      "ഈ രോഗത്തിന്റെ മലയാളം വിവരണം catalog.json-ൽ ചേർത്തിട്ടില്ല. ഇംഗ്ലീഷിൽ വായിക്കുന്നു.",
    viewRemedies: "മരുന്നുകൾ",
  },
};

function getCropMeta(cropId) {
  return CROP_META[cropId] || { icon: "🌱", tint: "#DCFCE7", accent: "#166534", tagline: "Leaf Disease AI" };
}

function formatPercent(val) {
  return `${(Number(val || 0) * 100).toFixed(1)}%`;
}

function getInitials(name) {
  const parts = String(name || "F").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "F";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatShortDate(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  } catch {
    return "";
  }
}

function formatDateTime(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function resolveImageUrl(rawUrl) {
  const clean = String(rawUrl || "").trim();
  if (!clean) return "";
  if (clean.startsWith("http://") || clean.startsWith("https://")) return clean;
  return `${API_BASE_URL}${clean.startsWith("/") ? clean : `/${clean}`}`;
}

export default function App() {
  const [screen, setScreen] = useState("crops"); // crops | scan | diagnosis | store | cart | orders | profile
  const [lang, setLang] = useState("en"); // en | ml
  const t = UI[lang];
  const [rewardsCfg, setRewardsCfg] = useState(DEFAULT_REWARDS);

  // Speech / TTS state
  const [availableVoices, setAvailableVoices] = useState([]);
  const [speaking, setSpeaking] = useState(false);
  const [ttsNotice, setTtsNotice] = useState("");

  // Broken product image tracking so missing URLs cleanly fall back to styled icons
  const [brokenImages, setBrokenImages] = useState({});

  // Crops & backend connectivity
  const [crops, setCrops] = useState([]);
  const [cropGateActive, setCropGateActive] = useState(false);
  const [selectedCrop, setSelectedCrop] = useState(null);
  const [loadingCrops, setLoadingCrops] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // Profile, loyalty & scan history state
  const [savedProfiles, setSavedProfiles] = useState([]);
  const [activeProfile, setActiveProfile] = useState(null);
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [loginPhone, setLoginPhone] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [scanHistory, setScanHistory] = useState([]);
  const [scanSummary, setScanSummary] = useState({
    total_scans: 0,
    recurring_count: 0,
    recurring_diseases: [],
  });
  const [loadingScans, setLoadingScans] = useState(false);

  // Profile form fields
  const [pName, setPName] = useState("");
  const [pPhone, setPPhone] = useState("");
  const [pDistrict, setPDistrict] = useState("Alappuzha");
  const [pVillage, setPVillage] = useState("");
  const [pAcres, setPAcres] = useState("");
  const [pCrops, setPCrops] = useState(["banana", "cocoa"]);
  const [pOrganic, setPOrganic] = useState(true);

  // Scan & diagnosis state
  const [pickedAsset, setPickedAsset] = useState(null);
  const [predicting, setPredicting] = useState(false);
  const [result, setResult] = useState(null);

  // Storefront state
  const [allProducts, setAllProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [storeScope, setStoreScope] = useState("selected"); // selected | all
  const [organicOnly, setOrganicOnly] = useState(false);
  const [affordableOnly, setAffordableOnly] = useState(false);
  const [storeSearch, setStoreSearch] = useState("");

  // Cart & checkout state
  const [cart, setCart] = useState({}); // { [productId]: { product, qty } }
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [coinMode, setCoinMode] = useState("none"); // none | min50 | max
  const [placingOrder, setPlacingOrder] = useState(false);
  const [lastOrder, setLastOrder] = useState(null);
  const [busyOrderId, setBusyOrderId] = useState("");

  // Orders
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const pickBestVoices = useCallback((voices) => {
    const list = Array.isArray(voices) ? voices : [];
    const mlVoice =
      list.find((v) => String(v.language || "").toLowerCase().replace("_", "-") === "ml-in") ||
      list.find((v) => String(v.language || "").toLowerCase().startsWith("ml")) ||
      null;
    const enVoice =
      list.find((v) => String(v.language || "").toLowerCase().replace("_", "-") === "en-in") ||
      list.find((v) => String(v.language || "").toLowerCase().startsWith("en")) ||
      null;
    return { mlVoice, enVoice };
  }, []);

  const loadVoices = useCallback(async () => {
    try {
      const voices = await Speech.getAvailableVoicesAsync();
      if (Array.isArray(voices)) {
        setAvailableVoices(voices);
        return voices;
      }
    } catch {
      // TTS engine may not expose voices immediately on first call
    }
    return [];
  }, []);

  const stopSpeech = useCallback(() => {
    try {
      Speech.stop();
    } catch {
      // Safe no-op
    }
    setSpeaking(false);
  }, []);

  useEffect(() => {
    loadVoices();
    return () => {
      try {
        Speech.stop();
      } catch {
        // Safe cleanup
      }
    };
  }, [loadVoices]);

  useEffect(() => {
    if (screen !== "diagnosis") {
      stopSpeech();
      setTtsNotice("");
    }
  }, [screen, stopSpeech]);

  const cropDisplayName = useCallback(
    (cropObj) => {
      if (!cropObj) return "";
      if (lang === "ml" && cropObj.name_ml) return cropObj.name_ml;
      return cropObj.name || "";
    },
    [lang]
  );

  const hydrateFormFromProfile = useCallback((prof) => {
    if (!prof) return;
    setPName(prof.name || "");
    setPPhone(prof.phone || "");
    setPDistrict(prof.district || "");
    setPVillage(prof.village || "");
    setPAcres(prof.farm_acres ? String(prof.farm_acres) : "");
    setPCrops(Array.isArray(prof.preferred_crops) ? prof.preferred_crops : []);
    setPOrganic(Boolean(prof.prefer_organic));
  }, []);

  const refreshAllProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const data = await fetchProducts();
      setAllProducts(data.products || []);
      if (data.rewards_config) setRewardsCfg(data.rewards_config);
      setBrokenImages({});
    } catch {
      // Keep UI quiet until user opens Store or Crops shows connection banner
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  const loadCrops = useCallback(async () => {
    setLoadingCrops(true);
    setErrorMsg("");
    try {
      const [cropData, cfgData] = await Promise.all([
        fetchCrops(),
        fetchRewardsConfig().catch(() => null),
      ]);
      if (cfgData) setRewardsCfg(cfgData);
      setCropGateActive(Boolean(cropData.crop_gate_active));
      const list = cropData.crops || [];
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

  const loadProfilesList = useCallback(async () => {
    setLoadingProfiles(true);
    try {
      const data = await fetchProfiles();
      const list = data.profiles || [];
      setSavedProfiles(list);
      setActiveProfile((prev) => {
        if (!prev) return null;
        return list.find((p) => p.user_id === prev.user_id) || prev;
      });
    } catch {
      // Handled gracefully
    } finally {
      setLoadingProfiles(false);
    }
  }, []);

  const loadScans = useCallback(async (uid) => {
    if (!uid) {
      setScanHistory([]);
      setScanSummary({ total_scans: 0, recurring_count: 0, recurring_diseases: [] });
      return;
    }
    setLoadingScans(true);
    try {
      const data = await fetchScanHistory(uid);
      setScanHistory(data.scans || []);
      setScanSummary(
        data.summary || { total_scans: 0, recurring_count: 0, recurring_diseases: [] }
      );
    } catch {
      // Keep previous list if transient network hiccup occurs
    } finally {
      setLoadingScans(false);
    }
  }, []);

  const loadOrders = useCallback(
    async (uidOverride) => {
      setLoadingOrders(true);
      try {
        const uid = uidOverride !== undefined ? uidOverride : activeProfile?.user_id || "";
        const data = await fetchOrders(uid);
        setOrders(data.orders || []);
      } catch (err) {
        Alert.alert("Orders Error", err.message);
      } finally {
        setLoadingOrders(false);
      }
    },
    [activeProfile?.user_id]
  );

  useEffect(() => {
    loadCrops();
    refreshAllProducts();
    loadProfilesList();
  }, [loadCrops, refreshAllProducts, loadProfilesList]);

  useEffect(() => {
    if (screen === "store") refreshAllProducts();
    if (screen === "orders") loadOrders();
    if (screen === "profile") {
      loadProfilesList();
      if (activeProfile?.user_id) {
        fetchProfile(activeProfile.user_id)
          .then((d) => setActiveProfile(d.profile))
          .catch(() => {});
        loadScans(activeProfile.user_id);
      }
    }
  }, [screen, refreshAllProducts, loadOrders, loadProfilesList, loadScans, activeProfile?.user_id]);

  // Derived loyalty & cart values
  const coinBalance = Number(activeProfile?.coin_balance || 0);
  const minRedeemCoins = Number(rewardsCfg.min_redeem_coins || 50);
  const coinValueInr = Number(rewardsCfg.coin_value_inr || 1);
  const earnRatePct = Number(rewardsCfg.earn_rate_percent || 10);

  const cheapestCoinProduct = useMemo(() => {
    if (!allProducts.length) return null;
    return allProducts.reduce((min, p) => {
      const c = Number(p.coin_price ?? p.price_inr);
      return !min || c < Number(min.coin_price ?? min.price_inr) ? p : min;
    }, null);
  }, [allProducts]);

  const affordableCount = useMemo(() => {
    if (!activeProfile) return 0;
    return allProducts.filter((p) => coinBalance >= Number(p.coin_price ?? p.price_inr)).length;
  }, [allProducts, activeProfile, coinBalance]);

  const visibleProducts = useMemo(() => {
    let list = [...allProducts];
    if (storeScope === "selected" && selectedCrop) {
      list = list.filter((p) => p.crop === selectedCrop.id);
    }
    if (organicOnly) {
      list = list.filter((p) => p.type === "organic");
    }
    if (affordableOnly) {
      list = activeProfile
        ? list.filter((p) => coinBalance >= Number(p.coin_price ?? p.price_inr))
        : [];
    }
    const q = storeSearch.trim().toLowerCase();
    if (q) {
      list = list.filter((p) => {
        const hay = [
          p.name,
          p.name_ml,
          p.disease_name,
          p.disease_name_ml,
          p.crop_name,
          p.crop_name_ml,
          p.vendor,
          p.dosage,
          p.dosage_ml,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }
    list.sort(
      (a, b) =>
        (a.type === "organic" ? 0 : 1) - (b.type === "organic" ? 0 : 1) ||
        a.price_inr - b.price_inr
    );
    return list;
  }, [
    allProducts,
    storeScope,
    selectedCrop,
    organicOnly,
    affordableOnly,
    storeSearch,
    activeProfile,
    coinBalance,
  ]);

  const cartItems = useMemo(() => Object.values(cart), [cart]);
  const cartCount = useMemo(
    () => cartItems.reduce((sum, entry) => sum + entry.qty, 0),
    [cartItems]
  );
  const cartTotal = useMemo(
    () => cartItems.reduce((sum, entry) => sum + Number(entry.product.price_inr) * entry.qty, 0),
    [cartItems]
  );

  const canUnlockRedeem = Boolean(
    activeProfile && (coinBalance >= minRedeemCoins || (cartTotal > 0 && coinBalance >= cartTotal))
  );

  const effectiveCoinsToRedeem = useMemo(() => {
    if (!activeProfile || cartTotal <= 0 || !canUnlockRedeem) return 0;
    if (coinMode === "none") return 0;
    if (coinMode === "min50") return Math.min(minRedeemCoins, coinBalance, cartTotal);
    return Math.min(coinBalance, cartTotal);
  }, [activeProfile, cartTotal, canUnlockRedeem, coinMode, coinBalance, minRedeemCoins]);

  const coinDiscountInr = Math.min(cartTotal, effectiveCoinsToRedeem * coinValueInr);
  const amountDueInr = Math.max(0, cartTotal - coinDiscountInr);
  const estimatedEarnCoins =
    !activeProfile || amountDueInr <= 0
      ? 0
      : Math.max(1, Math.floor((amountDueInr * earnRatePct) / 100));

  function toggleLang(nextLang) {
    if (nextLang === lang) return;
    stopSpeech();
    setTtsNotice("");
    setLang(nextLang);
  }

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

  function toggleCropPref(cropId) {
    setPCrops((prev) =>
      prev.includes(cropId) ? prev.filter((c) => c !== cropId) : [...prev, cropId]
    );
  }

  async function selectExistingProfile(prof) {
    try {
      const data = await fetchProfile(prof.user_id);
      setActiveProfile(data.profile);
      setEditingProfile(false);
      setCoinMode("none");
      loadOrders(data.profile.user_id);
      loadScans(data.profile.user_id);
      if (data.profile.preferred_crops?.length) {
        const matched = crops.find((c) => c.id === data.profile.preferred_crops[0]);
        if (matched) setSelectedCrop(matched);
      }
    } catch (err) {
      Alert.alert("Profile Error", err.message);
    }
  }

  async function handleSaveProfile() {
    if (!pName.trim()) {
      Alert.alert("Name Needed", "Please enter your farmer name.");
      return;
    }
    const payload = {
      name: pName.trim(),
      phone: pPhone.trim(),
      district: pDistrict.trim(),
      village: pVillage.trim(),
      farm_acres: parseFloat(pAcres) || 0,
      preferred_crops: pCrops,
      prefer_organic: pOrganic,
    };

    setSavingProfile(true);
    try {
      if (editingProfile && activeProfile) {
        const data = await updateProfile(activeProfile.user_id, payload);
        setActiveProfile(data.profile);
        setEditingProfile(false);
        loadProfilesList();
        Alert.alert("Profile Updated", "Your farm details have been saved.");
      } else {
        const data = await createProfile(payload);
        setActiveProfile(data.profile);
        setEditingProfile(false);
        setCoinMode("none");
        loadProfilesList();
        loadOrders(data.profile.user_id);
        loadScans(data.profile.user_id);
        Alert.alert(
          "Welcome to Cacao Guard!",
          `Profile created! You earned ${rewardsCfg.welcome_bonus} Welcome ${rewardsCfg.coin_name}.`
        );
      }
    } catch (err) {
      Alert.alert("Could Not Save Profile", err.message);
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePhoneLogin() {
    if (!loginPhone.trim()) return;
    setLoggingIn(true);
    try {
      const data = await loginProfileByPhone(loginPhone.trim());
      setActiveProfile(data.profile);
      setLoginPhone("");
      setCoinMode("none");
      loadOrders(data.profile.user_id);
      loadScans(data.profile.user_id);
      Alert.alert(
        "Welcome Back!",
        `Signed in as ${data.profile.name} (${data.profile.coin_balance} coins).`
      );
    } catch (err) {
      Alert.alert("Sign In Failed", err.message);
    } finally {
      setLoggingIn(false);
    }
  }

  function handleDeleteScan(scanId) {
    if (!activeProfile?.user_id) return;
    Alert.alert("Remove Scan", "Delete this diagnosis from your scan history?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const data = await deleteScanRecord(activeProfile.user_id, scanId);
            setScanHistory(data.scans || []);
            if (data.summary) setScanSummary(data.summary);
          } catch (err) {
            Alert.alert("Delete Error", err.message);
          }
        },
      },
    ]);
  }

  async function pickImage(useCamera) {
    try {
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!perm.granted) {
        Alert.alert(
          "Permission Needed",
          useCamera
            ? "Allow camera access to scan leaves."
            : "Allow photo library access to pick a leaf photo."
        );
        return;
      }

      const options = { mediaTypes: ["images"], quality: 0.8, allowsEditing: false };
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
      Alert.alert(
        "Model Not Ready",
        `Trained weights for ${selectedCrop.name} are not deployed yet.`
      );
      return;
    }
    if (!pickedAsset) {
      Alert.alert("No Photo", "Take a photo or choose one from your gallery first.");
      return;
    }

    stopSpeech();
    setTtsNotice("");
    setPredicting(true);
    try {
      const data = await predictDisease(
        selectedCrop.id,
        pickedAsset,
        activeProfile?.user_id || ""
      );
      setResult(data);
      setScreen("diagnosis");
      if (data.scan_saved && activeProfile?.user_id) {
        loadScans(activeProfile.user_id);
      }
    } catch (err) {
      Alert.alert("Diagnosis Failed", err.message);
    } finally {
      setPredicting(false);
    }
  }

  async function reAnalyzeWithCrop(targetCropId) {
    const targetCrop = crops.find((c) => c.id === targetCropId);
    if (!targetCrop) return;
    setSelectedCrop(targetCrop);
    if (!targetCrop.model_ready) {
      setResult(null);
      Alert.alert(
        "Model Not Ready",
        `Switched to ${targetCrop.name}, but its disease model is not deployed yet.`
      );
      setScreen("scan");
      return;
    }
    if (!pickedAsset) {
      setResult(null);
      setScreen("scan");
      return;
    }

    stopSpeech();
    setTtsNotice("");
    setPredicting(true);
    try {
      const data = await predictDisease(
        targetCrop.id,
        pickedAsset,
        activeProfile?.user_id || ""
      );
      setResult(data);
      setScreen("diagnosis");
      if (data.scan_saved && activeProfile?.user_id) {
        loadScans(activeProfile.user_id);
      }
    } catch (err) {
      Alert.alert("Diagnosis Failed", err.message);
    } finally {
      setPredicting(false);
    }
  }

  async function handleToggleSpeak() {
    if (!result) return;
    if (speaking) {
      stopSpeech();
      return;
    }

    let voices = availableVoices;
    if (!voices.length) {
      voices = await loadVoices();
    }
    const { mlVoice, enVoice } = pickBestVoices(voices);

    const isSuccess = result.status === "success";
    const firstProd = result.treatment?.products?.[0] || null;

    const buildEnglishText = () => {
      if (!isSuccess) {
        return result.message || "Please try another clear photo of your crop leaf.";
      }
      const parts = [
        `${result.crop_name}. Detected: ${result.diagnosis.display_label}.`,
        result.treatment?.advice || "",
      ];
      if (firstProd) {
        parts.push(`Recommended remedy: ${firstProd.name}. Dosage: ${firstProd.dosage}.`);
      }
      return parts.filter(Boolean).join(" ");
    };

    const buildMalayalamText = () => {
      if (!isSuccess) {
        return result.message_ml || "";
      }
      const parts = [
        `${result.crop_name_ml || result.crop_name}. കണ്ടെത്തിയ രോഗം: ${
          result.diagnosis.display_label_ml || result.diagnosis.display_label
        }.`,
        result.treatment?.advice_ml || "",
      ];
      if (firstProd && (firstProd.dosage_ml || firstProd.name_ml)) {
        parts.push(
          `ശുപാർശ ചെയ്യുന്ന മരുന്ന്: ${firstProd.name_ml || firstProd.name}. അളവ്: ${
            firstProd.dosage_ml || firstProd.dosage
          }.`
        );
      }
      return parts.filter(Boolean).join(" ");
    };

    let speechText = buildEnglishText();
    let options = {
      language: enVoice?.language || "en-IN",
      voice: enVoice?.identifier,
      rate: 0.95,
      pitch: 1.0,
    };

    if (lang === "ml") {
      const mlText = buildMalayalamText();
      if (!mlText.trim() || (isSuccess && !result.treatment?.advice_ml)) {
        setTtsNotice(t.noMlTextNote);
      } else if (!mlVoice) {
        setTtsNotice(t.noMlVoiceNote);
      } else {
        setTtsNotice("");
        speechText = mlText;
        options = {
          language: mlVoice.language || "ml-IN",
          voice: mlVoice.identifier,
          rate: 0.9,
          pitch: 1.0,
        };
      }
    } else {
      setTtsNotice("");
    }

    setSpeaking(true);
    try {
      Speech.speak(speechText, {
        ...options,
        onDone: () => setSpeaking(false),
        onStopped: () => setSpeaking(false),
        onError: () => {
          setSpeaking(false);
          Alert.alert("Voice Readout", "Could not start speech playback on this device.");
        },
      });
    } catch {
      setSpeaking(false);
      Alert.alert("Voice Readout", "Speech engine is unavailable on this device.");
    }
  }

  async function handleCheckout() {
    if (cartItems.length === 0) return;
    setPlacingOrder(true);
    try {
      const data = await createOrder({
        items: cartItems.map((entry) => ({ product_id: entry.product.id, qty: entry.qty })),
        customerName: activeProfile?.name || guestName || "Farmer",
        phone: activeProfile?.phone || guestPhone || "",
        cropType: selectedCrop?.id || "",
        userId: activeProfile?.user_id || "",
        coinsToRedeem: effectiveCoinsToRedeem,
      });
      setLastOrder(data.order);
      if (data.profile) setActiveProfile(data.profile);
      setCart({});
      setCoinMode("none");
      loadOrders(activeProfile?.user_id || "");

      if (data.order.payment_status === "PAID_COINS") {
        Alert.alert(
          "Bought with Coins!",
          `Order ${data.order.order_id} completed using ${data.order.coins_used} ${rewardsCfg.coin_name} (₹0 cash).`
        );
      }
    } catch (err) {
      Alert.alert("Checkout Error", err.message);
    } finally {
      setPlacingOrder(false);
    }
  }

  async function handleSandboxPay(orderId) {
    setBusyOrderId(orderId);
    try {
      const data = await confirmSandboxPayment(orderId);
      if (lastOrder?.order_id === orderId) setLastOrder(data.order);
      if (data.profile) setActiveProfile(data.profile);
      setOrders((prev) => prev.map((o) => (o.order_id === orderId ? data.order : o)));
      const earned = Number(data.coins_credited_now || 0);
      Alert.alert(
        "Payment Confirmed (Sandbox)",
        earned > 0
          ? `Order ${orderId} paid! You earned +${earned} ${rewardsCfg.coin_name}.`
          : `Order ${orderId} marked PAID_SANDBOX.`
      );
    } catch (err) {
      Alert.alert("Payment Error", err.message);
    } finally {
      setBusyOrderId("");
    }
  }

  async function handleCancelOrder(orderId) {
    setBusyOrderId(orderId);
    try {
      const data = await cancelOrder(orderId);
      if (lastOrder?.order_id === orderId) setLastOrder(data.order);
      if (data.profile) setActiveProfile(data.profile);
      setOrders((prev) => prev.map((o) => (o.order_id === orderId ? data.order : o)));
      const refunded = Number(data.coins_refunded || 0);
      Alert.alert(
        "Order Cancelled",
        refunded > 0
          ? `Refunded ${refunded} ${rewardsCfg.coin_name} to your wallet.`
          : `Order ${orderId} cancelled.`
      );
    } catch (err) {
      Alert.alert("Cancel Error", err.message);
    } finally {
      setBusyOrderId("");
    }
  }

  function renderProgressBar(ratio, fillColor = "#D99100", trackColor = "#E5E7EB", height = 8) {
    const clamped = Math.max(0, Math.min(1, Number(ratio || 0)));
    return (
      <View style={[styles.progressTrack, { backgroundColor: trackColor, height }]}>
        <View
          style={[
            styles.progressFill,
            { width: `${clamped * 100}%`, backgroundColor: fillColor, height },
          ]}
        />
      </View>
    );
  }

  function renderProductThumbnail(product, size = 66) {
    const isOrganic = product.type === "organic";
    const uri = resolveImageUrl(product.image_url);
    if (uri && !brokenImages[uri]) {
      return (
        <Image
          source={{ uri }}
          style={{ width: size, height: size, borderRadius: 12, backgroundColor: "#E5ECE6" }}
          resizeMode="cover"
          onError={() => setBrokenImages((prev) => ({ ...prev, [uri]: true }))}
        />
      );
    }
    return (
      <View
        style={[
          styles.prodThumbFallback,
          {
            width: size,
            height: size,
            backgroundColor: isOrganic ? "#DCFCE7" : "#E0E7FF",
          },
        ]}
      >
        <Text style={{ fontSize: Math.round(size * 0.42) }}>
          {getCropMeta(product.crop).icon}
        </Text>
        <View
          style={[
            styles.prodThumbCorner,
            { backgroundColor: isOrganic ? "#166534" : "#3730A3" },
          ]}
        >
          <Text style={styles.prodThumbCornerText}>{isOrganic ? "🌿" : "⚗️"}</Text>
        </View>
      </View>
    );
  }

  function renderProductCard(product) {
    const isOrganic = product.type === "organic";
    const inCartQty = cart[product.id]?.qty || 0;
    const coinPrice = Number(product.coin_price ?? product.price_inr);
    const earnCoins = Number(
      product.earn_coins ?? Math.max(1, Math.floor((product.price_inr * earnRatePct) / 100))
    );
    const canBuyFree = activeProfile && coinBalance >= coinPrice;
    const coinsShort = Math.max(0, coinPrice - coinBalance);

    const displayName = lang === "ml" && product.name_ml ? product.name_ml : product.name;
    const displaySubName =
      lang === "ml" && product.name_ml && product.name_ml !== product.name ? product.name : "";
    const displayDosage =
      lang === "ml" && product.dosage_ml ? product.dosage_ml : product.dosage;
    const displayDisease =
      lang === "ml" && product.disease_name_ml ? product.disease_name_ml : product.disease_name;
    const displayCrop =
      lang === "ml" && product.crop_name_ml ? product.crop_name_ml : product.crop_name;

    return (
      <View key={product.id} style={styles.productCard}>
        <View style={styles.rowBetween}>
          <View style={styles.rowGapTight}>
            <View style={[styles.badge, isOrganic ? styles.organicBadge : styles.chemBadge]}>
              <Text style={[styles.badgeText, isOrganic ? styles.organicText : styles.chemText]}>
                {isOrganic ? "ORGANIC" : "CHEMICAL"}
              </Text>
            </View>
            <View style={styles.earnChip}>
              <Text style={styles.earnChipText}>+{earnCoins} 🪙</Text>
            </View>
          </View>
          <Text style={styles.coinPriceTag}>🪙 {coinPrice} coins</Text>
        </View>

        <View style={[styles.rowGap, { marginTop: 10, alignItems: "flex-start" }]}>
          {renderProductThumbnail(product, 68)}
          <View style={{ flex: 1 }}>
            <Text style={styles.productTitle}>{displayName}</Text>
            {displaySubName ? <Text style={styles.miniMeta}>{displaySubName}</Text> : null}
            {displayDisease ? (
              <Text style={styles.metaText}>
                {getCropMeta(product.crop).icon} {displayCrop} • {displayDisease}
              </Text>
            ) : null}
            <Text style={styles.vendorText}>
              {t.vendor}: {product.vendor}
            </Text>
          </View>
        </View>

        <View style={styles.dosageBox}>
          <Text style={styles.dosageText}>
            {t.dosage}: {displayDosage}
          </Text>
        </View>

        {activeProfile ? (
          <View style={styles.productCoinMeter}>
            {canBuyFree ? (
              <Text style={styles.freeWithCoinsText}>
                ✨ Ready to buy FREE with your coins!
              </Text>
            ) : (
              <>
                <View style={[styles.rowBetween, { marginBottom: 4 }]}>
                  <Text style={styles.miniMeta}>Free w/ coins progress</Text>
                  <Text style={styles.miniMetaBold}>
                    {coinBalance} / {coinPrice}
                  </Text>
                </View>
                {renderProgressBar(coinBalance / coinPrice, "#D99100", "#FDE68A", 6)}
                <Text style={styles.miniMetaHint}>
                  Collect {coinsShort} more coins to buy free
                </Text>
              </>
            )}
          </View>
        ) : null}

        <View style={[styles.rowBetween, { marginTop: 12 }]}>
          <Text style={styles.priceText}>₹{product.price_inr}</Text>
          {inCartQty > 0 ? (
            <View style={styles.qtyBox}>
              <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(product.id, -1)}>
                <Text style={styles.qtyText}>−</Text>
              </TouchableOpacity>
              <Text style={styles.qtyNum}>{inCartQty}</Text>
              <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(product.id, 1)}>
                <Text style={styles.qtyText}>+</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.primaryBtnSmall} onPress={() => addToCart(product)}>
              <Text style={styles.primaryBtnText}>{t.addToCart}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  function renderHome() {
    const readyCount = crops.filter((c) => c.model_ready).length;
    const unlockRatio = Math.min(1, coinBalance / Math.max(1, minRedeemCoins));

    return (
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.heroCard}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.heroEyebrow}>
                {activeProfile
                  ? `WELCOME BACK, ${activeProfile.name.toUpperCase()}`
                  : "SMART AGRITECH ASSISTANT"}
              </Text>
              <Text style={styles.heroTitle}>
                {selectedCrop ? `Protecting ${cropDisplayName(selectedCrop)}` : "Scan. Diagnose. Treat."}
              </Text>
              <Text style={styles.heroSub}>
                Snap a leaf for crop-specific AI diagnosis, bilingual dosage advice, voice readout, and rewards.
              </Text>
            </View>
            <View style={styles.heroIconWrap}>
              <Text style={{ fontSize: 30 }}>
                {selectedCrop ? getCropMeta(selectedCrop.id).icon : "🌱"}
              </Text>
            </View>
          </View>

          <View style={[styles.rowGap, { marginTop: 14 }]}>
            <TouchableOpacity style={styles.heroPrimaryBtn} onPress={() => setScreen("scan")}>
              <Text style={styles.heroPrimaryText}>📷  {t.scanLeaf}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.heroGhostBtn} onPress={() => setScreen("profile")}>
              <Text style={styles.heroGhostText}>
                {activeProfile ? `🪙  ${coinBalance} Coins` : `🎁  +${rewardsCfg.welcome_bonus} Coins`}
              </Text>
            </TouchableOpacity>
          </View>

          {activeProfile ? (
            <View style={styles.heroProgressWrap}>
              <View style={[styles.rowBetween, { marginBottom: 5 }]}>
                <Text style={styles.heroProgressLabel}>
                  {coinBalance >= minRedeemCoins
                    ? "Redemption Unlocked! Spend coins in Cart"
                    : `${minRedeemCoins - coinBalance} more coins to unlock checkout discount`}
                </Text>
                <Text style={styles.heroProgressLabel}>
                  {coinBalance}/{minRedeemCoins}
                </Text>
              </View>
              {renderProgressBar(unlockRatio, "#FBBF24", "rgba(255,255,255,0.22)", 6)}
            </View>
          ) : null}
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statTile}>
            <Text style={styles.statNum}>
              {readyCount}/{crops.length || 4}
            </Text>
            <Text style={styles.statLabel}>AI Ready</Text>
          </View>
          <TouchableOpacity style={styles.statTile} onPress={() => setScreen("profile")}>
            <Text style={[styles.statNum, { color: "#B45309" }]}>
              {activeProfile ? coinBalance : "—"}
            </Text>
            <Text style={styles.statLabel}>Guard Coins</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.statTile} onPress={() => setScreen("store")}>
            <Text style={styles.statNum}>{allProducts.length}</Text>
            <Text style={styles.statLabel}>{t.viewRemedies}</Text>
          </TouchableOpacity>
        </View>

        {errorMsg ? (
          <View style={styles.warnBox}>
            <Text style={styles.warnTitle}>Backend Connection Issue</Text>
            <Text style={styles.warnText}>{errorMsg}</Text>
          </View>
        ) : null}

        <View style={[styles.rowBetween, { marginBottom: 10, marginTop: 4 }]}>
          <Text style={styles.sectionTitle}>{t.chooseCrop}</Text>
          <TouchableOpacity onPress={loadCrops}>
            <Text style={styles.linkText}>Refresh ↻</Text>
          </TouchableOpacity>
        </View>

        {loadingCrops ? (
          <ActivityIndicator size="large" color="#1F6E43" style={{ marginVertical: 20 }} />
        ) : null}

        <View style={styles.cropGrid}>
          {crops.map((crop) => {
            const meta = getCropMeta(crop.id);
            const isSelected = selectedCrop?.id === crop.id;
            return (
              <TouchableOpacity
                key={crop.id}
                style={[styles.cropGridCard, isSelected && styles.cropGridCardSelected]}
                onPress={() => {
                  setSelectedCrop(crop);
                  setResult(null);
                }}
              >
                <View style={styles.rowBetween}>
                  <View style={[styles.cropIconBubble, { backgroundColor: meta.tint }]}>
                    <Text style={{ fontSize: 22 }}>{meta.icon}</Text>
                  </View>
                  <View
                    style={[
                      styles.dotBadge,
                      crop.model_ready ? styles.readyBadge : styles.pendingBadge,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dotBadgeText,
                        crop.model_ready ? styles.readyText : styles.pendingText,
                      ]}
                    >
                      {crop.model_ready ? "READY" : "TRAIN"}
                    </Text>
                  </View>
                </View>
                <Text style={styles.cropCardTitle}>{cropDisplayName(crop)}</Text>
                <Text style={styles.cropCardTag} numberOfLines={1}>
                  {meta.tagline}
                </Text>
                <Text style={styles.miniMeta}>{crop.product_count} remedies</Text>
                <View style={[styles.rowGapTight, { marginTop: 10 }]}>
                  <TouchableOpacity
                    style={[styles.cropMiniPrimary, !crop.model_ready && styles.disabledBtn]}
                    onPress={() => {
                      setSelectedCrop(crop);
                      setScreen("scan");
                    }}
                  >
                    <Text style={styles.cropMiniPrimaryText}>{t.tabScan}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.cropMiniSecondary}
                    onPress={() => {
                      setSelectedCrop(crop);
                      setStoreScope("selected");
                      setScreen("store");
                    }}
                  >
                    <Text style={styles.cropMiniSecondaryText}>{t.tabStore}</Text>
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity style={styles.rewardStrip} onPress={() => setScreen("profile")}>
          <View style={styles.rowBetween}>
            <Text style={styles.rewardStripTitle}>🪙  How Guard Coins Work</Text>
            <Text style={styles.rewardStripLink}>
              {activeProfile ? "Open Wallet →" : "Join Free →"}
            </Text>
          </View>
          <View style={styles.rewardStepsRow}>
            <View style={styles.rewardStepBox}>
              <Text style={styles.rewardStepIcon}>1️⃣</Text>
              <Text style={styles.rewardStepText}>Buy medicines</Text>
            </View>
            <View style={styles.rewardStepBox}>
              <Text style={styles.rewardStepIcon}>2️⃣</Text>
              <Text style={styles.rewardStepText}>Earn {earnRatePct}% back</Text>
            </View>
            <View style={styles.rewardStepBox}>
              <Text style={styles.rewardStepIcon}>3️⃣</Text>
              <Text style={styles.rewardStepText}>Buy free w/ coins</Text>
            </View>
          </View>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  function renderScan() {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>{t.scannerTitle}</Text>
        <Text style={styles.subtitle}>
          Switch crops anytime—FastAPI loads only the model trained for that plant.
        </Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {crops.map((crop) => {
            const active = selectedCrop?.id === crop.id;
            return (
              <TouchableOpacity
                key={crop.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  setSelectedCrop(crop);
                  setResult(null);
                }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {getCropMeta(crop.id).icon} {cropDisplayName(crop)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text
          style={[
            styles.gateStatusText,
            { color: cropGateActive ? "#166534" : "#92400E" },
          ]}
        >
          {cropGateActive
            ? "🛡️ Crop Gate Active — blocks wrong leaves & non-plant photos"
            : "⚠️ Crop Gate not trained yet (run ml/train_crop_gate.py)"}
        </Text>

        {selectedCrop && !selectedCrop.model_ready ? (
          <View style={[styles.warnBox, { marginTop: 10 }]}>
            <Text style={styles.warnTitle}>{cropDisplayName(selectedCrop)} Model Still Training</Text>
            <Text style={styles.warnText}>
              Once {selectedCrop.id}_model.pt finishes saving in backend/models/, tap Refresh on Home.
            </Text>
          </View>
        ) : null}

        <View style={styles.viewfinder}>
          {pickedAsset ? (
            <Image
              source={{ uri: pickedAsset.uri }}
              style={styles.previewImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.viewfinderEmpty}>
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />
              <Text style={{ fontSize: 42, marginBottom: 8 }}>🍃</Text>
              <Text style={styles.viewfinderTitle}>
                Frame one {cropDisplayName(selectedCrop) || "plant"} leaf or pod
              </Text>
              <Text style={styles.viewfinderHint}>Good daylight gives the clearest prediction</Text>
            </View>
          )}
        </View>

        <View style={styles.tipsRow}>
          <Text style={styles.tipPill}>☀️ Daylight</Text>
          <Text style={styles.tipPill}>🔍 Close-Up</Text>
          <Text style={styles.tipPill}>🎯 Plain Bg</Text>
        </View>

        <View style={styles.rowGap}>
          <TouchableOpacity
            style={[styles.secondaryBtn, { flex: 1 }]}
            onPress={() => pickImage(true)}
          >
            <Text style={styles.secondaryBtnText}>📷  Camera</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.secondaryBtn, { flex: 1 }]}
            onPress={() => pickImage(false)}
          >
            <Text style={styles.secondaryBtnText}>🖼️  Gallery</Text>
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
            <Text style={styles.primaryBtnText}>{t.analyzeBtn}</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    );
  }

  function renderDiagnosis() {
    if (!result) return renderScan();
    const isSuccess = result.status === "success";
    const isWrongCrop = result.status === "wrong_crop";
    const isUnsupported = result.status === "unsupported_crop";
    const isGateRejection = isWrongCrop || isUnsupported;
    const isGateBreakdown =
      isGateRejection ||
      (result.status === "uncertain" &&
        Boolean(result.gate_check?.active) &&
        !result.diagnosis &&
        (result.top_predictions || []).every(
          (p) =>
            p.label === "other_or_non_plant" ||
            Object.prototype.hasOwnProperty.call(CROP_META, p.label)
        ));

    const treatment = result.treatment || {};
    const productsList = treatment.products || [];
    const conf = Number(result.diagnosis?.confidence || 0);
    const confColor = conf >= 0.8 ? "#1F6E43" : "#D97706";

    const displayCrop =
      lang === "ml" && result.crop_name_ml ? result.crop_name_ml : result.crop_name;
    const displayDetectedCrop =
      lang === "ml" && result.detected_crop_name_ml
        ? result.detected_crop_name_ml
        : result.detected_crop_name;
    const displayDiag = isSuccess
      ? lang === "ml" && result.diagnosis.display_label_ml
        ? result.diagnosis.display_label_ml
        : result.diagnosis.display_label
      : "";
    const displayAdvice =
      lang === "ml" && treatment.advice_ml ? treatment.advice_ml : treatment.advice;
    const displayMessage =
      lang === "ml" && result.message_ml ? result.message_ml : result.message;

    const warnHeading = isWrongCrop
      ? `Looks Like ${displayDetectedCrop || "Another Crop"}`
      : isUnsupported
      ? "Not a Supported Crop Leaf"
      : result.status === "non_plant"
      ? "No Clear Plant Detected"
      : "Low Confidence Photo";

    return (
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.rowBetween, { marginBottom: 8 }]}>
          <Text style={styles.sectionTitle}>{t.diagnosisReport}</Text>
          <TouchableOpacity
            style={[styles.listenBtn, speaking && styles.listenBtnActive]}
            onPress={handleToggleSpeak}
          >
            <Text style={[styles.listenBtnText, speaking && styles.listenBtnTextActive]}>
              {speaking ? `⏹  ${t.stop}` : `🔊  ${t.listen}`}
            </Text>
          </TouchableOpacity>
        </View>

        {ttsNotice ? (
          <View style={styles.ttsNoticeBox}>
            <Text style={styles.ttsNoticeText}>ℹ️ {ttsNotice}</Text>
          </View>
        ) : null}

        {pickedAsset ? (
          <Image
            source={{ uri: pickedAsset.uri }}
            style={styles.resultThumb}
            resizeMode="cover"
          />
        ) : null}

        {!isSuccess ? (
          <View style={styles.warnBox}>
            <Text style={styles.warnTitle}>{warnHeading}</Text>
            <Text style={styles.warnText}>{displayMessage}</Text>
            {isWrongCrop && result.detected_crop ? (
              <TouchableOpacity
                style={[styles.primaryBtn, predicting && styles.disabledBtn]}
                disabled={predicting}
                onPress={() => reAnalyzeWithCrop(result.detected_crop)}
              >
                {predicting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    Switch to {displayDetectedCrop} & Re-analyze
                  </Text>
                )}
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.metaText}>
                {getCropMeta(result.crop).icon} {displayCrop}
              </Text>
              <View style={[styles.badge, styles.readyBadge]}>
                <Text style={[styles.badgeText, styles.readyText]}>
                  {String(treatment.status || "unknown").replace("_", " ").toUpperCase()}
                </Text>
              </View>
            </View>
            {result.gate_check?.active ? (
              <Text style={styles.gateVerifiedText}>
                ✓ Crop Gate Verified ({formatPercent(result.gate_check.selected_crop_prob)}{" "}
                {displayCrop})
              </Text>
            ) : null}
            <Text style={styles.diagnosisTitle}>{displayDiag}</Text>
            {lang === "ml" && result.diagnosis.display_label_ml ? (
              <Text style={styles.miniMeta}>{result.diagnosis.display_label}</Text>
            ) : null}
            <View style={{ marginTop: 8 }}>
              <View style={[styles.rowBetween, { marginBottom: 4 }]}>
                <Text style={styles.miniMeta}>AI Confidence</Text>
                <Text style={[styles.confidenceText, { color: confColor }]}>
                  {formatPercent(conf)}
                </Text>
              </View>
              {renderProgressBar(conf, confColor, "#E5E7EB", 8)}
            </View>
            <View style={styles.adviceBox}>
              <Text style={styles.adviceHeading}>{t.recommendedAction}</Text>
              <Text style={styles.adviceText}>{displayAdvice}</Text>
            </View>
            {result.scan_saved ? (
              <Text style={styles.scanSavedPill}>
                ✓ {t.savedToProfile} ({activeProfile?.name})
              </Text>
            ) : !activeProfile ? (
              <TouchableOpacity onPress={() => setScreen("profile")}>
                <Text style={[styles.miniMetaHint, { textDecorationLine: "underline", marginTop: 8 }]}>
                  {t.guestScanHint}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}

        {isSuccess && productsList.length > 0 ? (
          <View style={{ marginTop: 4 }}>
            <Text style={styles.subSectionTitle}>{t.prescribedRemedies}</Text>
            {productsList.map((p) =>
              renderProductCard({
                ...p,
                crop: result.crop,
                crop_name: result.crop_name,
                crop_name_ml: result.crop_name_ml,
                disease_name: result.diagnosis.display_label,
                disease_name_ml: result.diagnosis.display_label_ml,
              })
            )}
          </View>
        ) : null}

        {isSuccess && productsList.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.metaText}>
              No product linked for this result. Follow the management advice above or consult your local Krishi Bhavan.
            </Text>
          </View>
        ) : null}

        {result.top_predictions?.length ? (
          <View style={styles.card}>
            <Text style={styles.subSectionTitle}>
              {isGateBreakdown ? "Crop Gate Breakdown" : "Model Breakdown"}
            </Text>
            {result.top_predictions.map((item) => (
              <View key={item.label} style={{ marginTop: 8 }}>
                <View style={[styles.rowBetween, { marginBottom: 3 }]}>
                  <Text style={styles.metaText}>
                    {lang === "ml" && item.display_label_ml
                      ? item.display_label_ml
                      : item.display_label}
                  </Text>
                  <Text style={styles.metaBold}>{formatPercent(item.confidence)}</Text>
                </View>
                {renderProgressBar(
                  item.confidence,
                  isGateBreakdown ? "#B45309" : "#2D6A4F",
                  "#E5E7EB",
                  6
                )}
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.rowGap}>
          <TouchableOpacity
            style={[styles.secondaryBtn, { flex: 1 }]}
            onPress={() => setScreen("scan")}
          >
            <Text style={styles.secondaryBtnText}>{t.scanAgain}</Text>
          </TouchableOpacity>
          {cartCount > 0 ? (
            <TouchableOpacity
              style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]}
              onPress={() => setScreen("cart")}
            >
              <Text style={styles.primaryBtnText}>
                {t.checkout} ({cartCount})
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    );
  }

  function renderStore() {
    return (
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.sectionTitle}>{t.storeTitle}</Text>

        <View style={styles.searchBox}>
          <Text style={styles.searchIcon}>🔍</Text>
          <TextInput
            style={styles.searchInput}
            placeholder={t.searchPlaceholder}
            placeholderTextColor="#6B7280"
            value={storeSearch}
            onChangeText={setStoreSearch}
            returnKeyType="search"
          />
          {storeSearch ? (
            <TouchableOpacity style={styles.searchClearBtn} onPress={() => setStoreSearch("")}>
              <Text style={styles.searchClearText}>×</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity style={styles.storeCoinBanner} onPress={() => setScreen("profile")}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.storeCoinTitle}>
                {activeProfile
                  ? `🪙 ${coinBalance} ${rewardsCfg.coin_name} (= ₹${coinBalance * coinValueInr})`
                  : `🪙 Earn ${earnRatePct}% Back as ${rewardsCfg.coin_name}`}
              </Text>
              <Text style={styles.storeCoinSub}>
                {activeProfile
                  ? `${affordableCount} product${
                      affordableCount === 1 ? "" : "s"
                    } buyable free with your coins right now`
                  : `Create a profile for +${rewardsCfg.welcome_bonus} free welcome coins`}
              </Text>
            </View>
            <Text style={styles.storeCoinArrow}>→</Text>
          </View>
        </TouchableOpacity>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          <TouchableOpacity
            style={[styles.chip, storeScope === "selected" && styles.chipActive]}
            onPress={() => setStoreScope("selected")}
          >
            <Text style={[styles.chipText, storeScope === "selected" && styles.chipTextActive]}>
              {selectedCrop
                ? `${getCropMeta(selectedCrop.id).icon} ${cropDisplayName(selectedCrop)}`
                : "Selected Crop"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, storeScope === "all" && styles.chipActive]}
            onPress={() => setStoreScope("all")}
          >
            <Text style={[styles.chipText, storeScope === "all" && styles.chipTextActive]}>
              {t.allCrops}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, organicOnly && styles.chipActive]}
            onPress={() => setOrganicOnly((v) => !v)}
          >
            <Text style={[styles.chipText, organicOnly && styles.chipTextActive]}>
              🌿 {t.organic}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, affordableOnly && styles.chipGoldActive]}
            onPress={() => {
              if (!activeProfile) {
                Alert.alert(
                  "Profile Needed",
                  "Create a farmer profile first to collect and redeem Guard Coins."
                );
                setScreen("profile");
                return;
              }
              setAffordableOnly((v) => !v);
            }}
          >
            <Text style={[styles.chipText, affordableOnly && styles.chipGoldText]}>
              🪙 {t.buyWithCoins}
            </Text>
          </TouchableOpacity>
        </ScrollView>

        {!loadingProducts ? (
          <Text style={[styles.miniMeta, { marginBottom: 8, marginTop: 2 }]}>
            Showing {visibleProducts.length} remed{visibleProducts.length === 1 ? "y" : "ies"}
          </Text>
        ) : null}

        {loadingProducts ? (
          <ActivityIndicator size="large" color="#1F6E43" style={{ marginVertical: 20 }} />
        ) : null}

        {!loadingProducts && visibleProducts.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>No matching medicines</Text>
            <Text style={styles.metaText}>
              {storeSearch
                ? `No remedies matched "${storeSearch}". Try switching to All Crops or clearing your search.`
                : affordableOnly
                ? "Keep buying or earning coins—products unlock here once your coin balance covers their price."
                : "Try switching to All Crops or turning off filters."}
            </Text>
            {storeSearch ? (
              <TouchableOpacity
                style={[styles.outlineBtn, { marginTop: 10 }]}
                onPress={() => setStoreSearch("")}
              >
                <Text style={styles.outlineBtnText}>{t.clearSearch}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {visibleProducts.map(renderProductCard)}
      </ScrollView>
    );
  }

  function renderCart() {
    const isFullCoinBuy = activeProfile && cartTotal > 0 && coinBalance >= cartTotal;

    return (
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.sectionTitle}>Cart & Checkout</Text>

          {lastOrder && cartItems.length === 0 ? (
            <View
              style={[
                styles.card,
                lastOrder.payment_status === "PAID_COINS" && styles.goldOrderCard,
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{lastOrder.order_id}</Text>
                <View
                  style={[
                    styles.badge,
                    lastOrder.payment_status === "PAID_COINS"
                      ? styles.goldBadge
                      : lastOrder.payment_status === "PAID_SANDBOX"
                      ? styles.readyBadge
                      : styles.pendingBadge,
                  ]}
                >
                  <Text
                    style={[
                      styles.badgeText,
                      lastOrder.payment_status === "PAID_COINS"
                        ? styles.goldBadgeText
                        : lastOrder.payment_status === "PAID_SANDBOX"
                        ? styles.readyText
                        : styles.pendingText,
                    ]}
                  >
                    {lastOrder.payment_status}
                  </Text>
                </View>
              </View>
              <Text style={styles.metaText}>
                Subtotal: ₹{lastOrder.total_inr}
                {lastOrder.coins_used > 0 ? `  •  Coins Used: −${lastOrder.coins_used} 🪙` : ""}
              </Text>
              <Text style={[styles.priceText, { marginTop: 4 }]}>
                Cash Due: ₹{lastOrder.amount_due_inr ?? lastOrder.total_inr}
              </Text>
              {lastOrder.coins_earned > 0 && lastOrder.payment_status === "PENDING_SANDBOX" ? (
                <Text style={styles.earnNote}>
                  Complete payment to unlock +{lastOrder.coins_earned} {rewardsCfg.coin_name}!
                </Text>
              ) : null}

              {lastOrder.payment_status === "PENDING_SANDBOX" ? (
                <TouchableOpacity
                  style={styles.primaryBtn}
                  disabled={busyOrderId === lastOrder.order_id}
                  onPress={() => handleSandboxPay(lastOrder.order_id)}
                >
                  <Text style={styles.primaryBtnText}>
                    {busyOrderId === lastOrder.order_id
                      ? "Confirming..."
                      : `Simulate GPay / PhonePe Paid (₹${
                          lastOrder.amount_due_inr ?? lastOrder.total_inr
                        })`}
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
              <Text style={styles.cardTitle}>Your cart is empty</Text>
              <Text style={styles.metaText}>Scan a leaf or explore remedies in the Store tab.</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => setScreen("store")}>
                <Text style={styles.primaryBtnText}>Browse Remedies</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {cartItems.length > 0 && !activeProfile ? (
            <TouchableOpacity style={styles.storeCoinBanner} onPress={() => setScreen("profile")}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.storeCoinTitle}>
                    🎁 Create profile for +{rewardsCfg.welcome_bonus} Coins
                  </Text>
                  <Text style={styles.storeCoinSub}>
                    Collect coins on this order and buy future medicines free.
                  </Text>
                </View>
                <Text style={styles.storeCoinArrow}>→</Text>
              </View>
            </TouchableOpacity>
          ) : null}

          {cartItems.map(({ product, qty }) => (
            <View key={product.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={[styles.rowGap, { flex: 1, paddingRight: 8 }]}>
                  {renderProductThumbnail(product, 48)}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.productTitle}>
                      {lang === "ml" && product.name_ml ? product.name_ml : product.name}
                    </Text>
                    <Text style={styles.metaText}>
                      ₹{product.price_inr} each • 🪙 {product.coin_price ?? product.price_inr}
                    </Text>
                  </View>
                </View>
                <View style={styles.qtyBox}>
                  <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(product.id, -1)}>
                    <Text style={styles.qtyText}>−</Text>
                  </TouchableOpacity>
                  <Text style={styles.qtyNum}>{qty}</Text>
                  <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(product.id, 1)}>
                    <Text style={styles.qtyText}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))}

          {cartItems.length > 0 && activeProfile ? (
            <View style={styles.coinCheckoutCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.coinCheckoutTitle}>🪙 Redeem {rewardsCfg.coin_name}</Text>
                <Text style={styles.coinCheckoutBal}>Balance: {coinBalance}</Text>
              </View>

              {!canUnlockRedeem ? (
                <View style={{ marginTop: 8 }}>
                  <Text style={styles.metaText}>
                    Collect {Math.max(0, minRedeemCoins - coinBalance)} more coins to unlock checkout redemption.
                  </Text>
                  <View style={{ marginTop: 6 }}>
                    {renderProgressBar(
                      coinBalance / Math.max(1, minRedeemCoins),
                      "#D99100",
                      "#FDE68A",
                      7
                    )}
                  </View>
                </View>
              ) : (
                <View style={[styles.rowGapTight, { marginTop: 10, flexWrap: "wrap" }]}>
                  <TouchableOpacity
                    style={[styles.coinOptionBtn, coinMode === "none" && styles.coinOptionActive]}
                    onPress={() => setCoinMode("none")}
                  >
                    <Text
                      style={[
                        styles.coinOptionText,
                        coinMode === "none" && styles.coinOptionTextActive,
                      ]}
                    >
                      No Coins
                    </Text>
                  </TouchableOpacity>
                  {coinBalance > minRedeemCoins &&
                  cartTotal > minRedeemCoins &&
                  !isFullCoinBuy ? (
                    <TouchableOpacity
                      style={[
                        styles.coinOptionBtn,
                        coinMode === "min50" && styles.coinOptionActive,
                      ]}
                      onPress={() => setCoinMode("min50")}
                    >
                      <Text
                        style={[
                          styles.coinOptionText,
                          coinMode === "min50" && styles.coinOptionTextActive,
                        ]}
                      >
                        Use {minRedeemCoins} (−₹{minRedeemCoins * coinValueInr})
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={[
                      styles.coinOptionBtn,
                      coinMode === "max" && styles.coinOptionGoldActive,
                    ]}
                    onPress={() => setCoinMode("max")}
                  >
                    <Text
                      style={[
                        styles.coinOptionText,
                        coinMode === "max" && styles.coinOptionGoldText,
                      ]}
                    >
                      {isFullCoinBuy
                        ? `Pay FREE (${cartTotal} coins)`
                        : `Use All ${Math.min(coinBalance, cartTotal)} (−₹${
                            Math.min(coinBalance, cartTotal) * coinValueInr
                          })`}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ) : null}

          {cartItems.length > 0 ? (
            <View style={styles.card}>
              {!activeProfile ? (
                <>
                  <Text style={styles.subSectionTitle}>Guest Details (Sandbox)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Farmer Name"
                    value={guestName}
                    onChangeText={setGuestName}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Phone (optional)"
                    keyboardType="phone-pad"
                    value={guestPhone}
                    onChangeText={setGuestPhone}
                  />
                </>
              ) : (
                <Text style={styles.metaText}>
                  Ordering as <Text style={styles.metaBold}>{activeProfile.name}</Text>
                  {activeProfile.district ? ` (${activeProfile.district})` : ""}
                </Text>
              )}

              <View style={styles.divider} />
              <View style={styles.rowBetween}>
                <Text style={styles.metaText}>Cart Subtotal</Text>
                <Text style={styles.metaBold}>₹{cartTotal}</Text>
              </View>
              {effectiveCoinsToRedeem > 0 ? (
                <View style={[styles.rowBetween, { marginTop: 4 }]}>
                  <Text style={[styles.metaText, { color: "#B45309" }]}>
                    {rewardsCfg.coin_name} Applied ({effectiveCoinsToRedeem})
                  </Text>
                  <Text style={[styles.metaBold, { color: "#B45309" }]}>
                    −₹{coinDiscountInr}
                  </Text>
                </View>
              ) : null}
              <View style={[styles.rowBetween, { marginTop: 8 }]}>
                <Text style={styles.cardTitle}>Amount Due</Text>
                <Text style={styles.priceText}>
                  {amountDueInr === 0 ? "FREE (Coins)" : `₹${amountDueInr}`}
                </Text>
              </View>
              {activeProfile && estimatedEarnCoins > 0 ? (
                <Text style={styles.earnNote}>
                  🪙 You will earn +{estimatedEarnCoins} {rewardsCfg.coin_name} after payment.
                </Text>
              ) : null}

              <TouchableOpacity
                style={[styles.primaryBtn, amountDueInr === 0 && styles.goldBtn]}
                disabled={placingOrder}
                onPress={handleCheckout}
              >
                {placingOrder ? (
                  <ActivityIndicator color={amountDueInr === 0 ? "#451A03" : "#FFFFFF"} />
                ) : (
                  <Text
                    style={[
                      styles.primaryBtnText,
                      amountDueInr === 0 && { color: "#451A03" },
                    ]}
                  >
                    {amountDueInr === 0
                      ? `Buy with ${effectiveCoinsToRedeem} Coins (₹0)`
                      : `Place Order (UPI Sandbox — ₹${amountDueInr})`}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  function renderOrders() {
    const paidCoinOrders = orders.filter((o) => o.payment_status === "PAID_COINS").length;
    const pendingOrders = orders.filter((o) => o.payment_status === "PENDING_SANDBOX").length;

    return (
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.rowBetween, { marginBottom: 10 }]}>
          <Text style={styles.sectionTitle}>
            {activeProfile ? `${activeProfile.name}'s Orders` : t.tabOrders}
          </Text>
          <TouchableOpacity onPress={() => loadOrders()}>
            <Text style={styles.linkText}>Refresh ↻</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statTile}>
            <Text style={styles.statNum}>{orders.length}</Text>
            <Text style={styles.statLabel}>Total</Text>
          </View>
          <View style={styles.statTile}>
            <Text style={[styles.statNum, { color: "#B45309" }]}>{pendingOrders}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>
          <View style={styles.statTile}>
            <Text style={[styles.statNum, { color: "#166534" }]}>{paidCoinOrders}</Text>
            <Text style={styles.statLabel}>Free w/ Coins</Text>
          </View>
        </View>

        {loadingOrders ? (
          <ActivityIndicator size="large" color="#1F6E43" style={{ marginVertical: 20 }} />
        ) : null}
        {!loadingOrders && orders.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>No orders yet</Text>
            <Text style={styles.metaText}>
              Buy a remedy in the Store tab to start earning {rewardsCfg.coin_name}.
            </Text>
          </View>
        ) : null}

        {orders.map((order) => {
          const st = order.payment_status;
          const badgeStyle =
            st === "PAID_COINS"
              ? styles.goldBadge
              : st === "PAID_SANDBOX"
              ? styles.readyBadge
              : st === "CANCELLED"
              ? styles.mutedBadge
              : styles.pendingBadge;
          const badgeTextStyle =
            st === "PAID_COINS"
              ? styles.goldBadgeText
              : st === "PAID_SANDBOX"
              ? styles.readyText
              : st === "CANCELLED"
              ? styles.mutedText
              : styles.pendingText;

          return (
            <View key={order.order_id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.productTitle}>{order.order_id}</Text>
                <View style={[styles.badge, badgeStyle]}>
                  <Text style={[styles.badgeText, badgeTextStyle]}>{st}</Text>
                </View>
              </View>
              <Text style={styles.metaText}>
                {order.customer_name} • {order.items?.length || 0} item(s) • Cash ₹
                {order.amount_due_inr ?? order.total_inr}
              </Text>
              {order.coins_used > 0 ? (
                <Text style={styles.miniMetaHint}>
                  🪙 Used {order.coins_used} coins (−₹{order.coin_discount_inr || order.coins_used})
                </Text>
              ) : null}
              {order.coins_earned > 0 && st === "PAID_SANDBOX" ? (
                <Text style={[styles.miniMetaHint, { color: "#166534", fontWeight: "700" }]}>
                  ✨ Earned +{order.coins_earned} {rewardsCfg.coin_name}
                </Text>
              ) : null}

              {st === "PENDING_SANDBOX" ? (
                <View style={[styles.rowGap, { marginTop: 10 }]}>
                  <TouchableOpacity
                    style={[styles.primaryBtnSmall, { flex: 1, alignItems: "center" }]}
                    disabled={busyOrderId === order.order_id}
                    onPress={() => handleSandboxPay(order.order_id)}
                  >
                    <Text style={styles.primaryBtnText}>Mark Paid</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.secondaryBtnSmall, { backgroundColor: "#FEE2E2" }]}
                    disabled={busyOrderId === order.order_id}
                    onPress={() => handleCancelOrder(order.order_id)}
                  >
                    <Text style={[styles.secondaryBtnText, { color: "#991B1B" }]}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    );
  }

  function renderProfileForm() {
    return (
      <View style={styles.card}>
        <Text style={styles.subSectionTitle}>
          {editingProfile ? "Edit Farmer Profile" : "Create Your Farmer Profile"}
        </Text>
        <Text style={styles.metaText}>
          {editingProfile
            ? "Update your Kerala farm details and crop preferences."
            : `Get +${rewardsCfg.welcome_bonus} Welcome ${rewardsCfg.coin_name} instantly when you join!`}
        </Text>

        <Text style={styles.inputLabel}>Full Name *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., Arjun Nair"
          value={pName}
          onChangeText={setPName}
        />

        <Text style={styles.inputLabel}>Phone Number (for sign-in)</Text>
        <TextInput
          style={styles.input}
          placeholder="10-digit mobile number"
          keyboardType="phone-pad"
          value={pPhone}
          onChangeText={setPPhone}
        />

        <Text style={styles.inputLabel}>District (Kerala)</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {KERALA_DISTRICTS.map((dist) => {
            const active = pDistrict === dist;
            return (
              <TouchableOpacity
                key={dist}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setPDistrict(dist)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{dist}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <TextInput
          style={[styles.input, { marginTop: 8 }]}
          placeholder="Or type another district"
          value={pDistrict}
          onChangeText={setPDistrict}
        />

        <View style={styles.rowGap}>
          <View style={{ flex: 1.4 }}>
            <Text style={styles.inputLabel}>Village / Town</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Chengannur"
              value={pVillage}
              onChangeText={setPVillage}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.inputLabel}>Farm Acres</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., 2.5"
              keyboardType="decimal-pad"
              value={pAcres}
              onChangeText={setPAcres}
            />
          </View>
        </View>

        <Text style={styles.inputLabel}>Crops You Grow</Text>
        <View style={[styles.rowGapTight, { flexWrap: "wrap", marginBottom: 8 }]}>
          {crops.map((crop) => {
            const active = pCrops.includes(crop.id);
            return (
              <TouchableOpacity
                key={crop.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => toggleCropPref(crop.id)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {getCropMeta(crop.id).icon} {cropDisplayName(crop)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          style={[styles.toggleRow, pOrganic && styles.toggleRowActive]}
          onPress={() => setPOrganic((v) => !v)}
        >
          <Text style={styles.toggleText}>🌿 Prefer organic / low-chemical remedies first</Text>
          <Text style={[styles.metaBold, { color: pOrganic ? "#166534" : "#6B7280" }]}>
            {pOrganic ? "ON" : "OFF"}
          </Text>
        </TouchableOpacity>

        <View style={styles.rowGap}>
          {editingProfile ? (
            <TouchableOpacity
              style={[styles.secondaryBtn, { flex: 1, marginTop: 12 }]}
              onPress={() => setEditingProfile(false)}
            >
              <Text style={styles.secondaryBtnText}>Cancel</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={[styles.primaryBtn, { flex: 1.5 }]}
            disabled={savingProfile}
            onPress={handleSaveProfile}
          >
            {savingProfile ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {editingProfile ? "Save Changes" : `Create Profile (+${rewardsCfg.welcome_bonus} 🪙)`}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  function renderProfile() {
    const cheapestCost = Number(
      cheapestCoinProduct?.coin_price ?? cheapestCoinProduct?.price_inr ?? 160
    );
    const goalRatio = Math.min(1, coinBalance / Math.max(1, cheapestCost));
    const unlockRatio = Math.min(1, coinBalance / Math.max(1, minRedeemCoins));

    return (
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.sectionTitle}>Farmer Profile & Rewards</Text>

          {!activeProfile ? (
            <>
              <View style={styles.walletHeroCard}>
                <Text style={styles.walletHeroEyebrow}>LOYALTY WALLET</Text>
                <Text style={styles.walletHeroTitle}>🪙 Collect {rewardsCfg.coin_name}</Text>
                <Text style={styles.walletHeroSub}>
                  Join now for {rewardsCfg.welcome_bonus} welcome coins. Earn {earnRatePct}% back on purchases and save every leaf scan.
                </Text>
              </View>

              {renderProfileForm()}

              <View style={styles.card}>
                <Text style={styles.subSectionTitle}>Already Registered? Sign In by Phone</Text>
                <View style={styles.rowGap}>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    placeholder="Phone number"
                    keyboardType="phone-pad"
                    value={loginPhone}
                    onChangeText={setLoginPhone}
                  />
                  <TouchableOpacity
                    style={styles.primaryBtnSmall}
                    disabled={loggingIn}
                    onPress={handlePhoneLogin}
                  >
                    <Text style={styles.primaryBtnText}>{loggingIn ? "..." : "Sign In"}</Text>
                  </TouchableOpacity>
                </View>

                {loadingProfiles ? (
                  <ActivityIndicator color="#1F6E43" style={{ marginTop: 12 }} />
                ) : null}
                {savedProfiles.length > 0 ? (
                  <View style={{ marginTop: 12 }}>
                    <Text style={styles.inputLabel}>Saved Profiles on Server</Text>
                    {savedProfiles.map((p) => (
                      <TouchableOpacity
                        key={p.user_id}
                        style={styles.savedProfRow}
                        onPress={() => selectExistingProfile(p)}
                      >
                        <View
                          style={[
                            styles.avatarSmall,
                            { backgroundColor: p.avatar_color || "#1F6E43" },
                          ]}
                        >
                          <Text style={styles.avatarSmallText}>{getInitials(p.name)}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.metaBold}>{p.name}</Text>
                          <Text style={styles.miniMeta}>
                            {p.district || "Kerala"} • {p.coin_balance} coins • {p.scan_count || 0} scans
                          </Text>
                        </View>
                        <Text style={styles.linkText}>Open →</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
              </View>
            </>
          ) : editingProfile ? (
            renderProfileForm()
          ) : (
            <>
              <View style={styles.card}>
                <View style={[styles.rowGap, { flex: 1 }]}>
                  <View
                    style={[
                      styles.avatarLarge,
                      { backgroundColor: activeProfile.avatar_color || "#1F6E43" },
                    ]}
                  >
                    <Text style={styles.avatarLargeText}>
                      {getInitials(activeProfile.name)}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{activeProfile.name}</Text>
                    <Text style={styles.metaText}>
                      {[activeProfile.village, activeProfile.district]
                        .filter(Boolean)
                        .join(", ") || "Kerala Farmer"}
                      {activeProfile.farm_acres ? ` • ${activeProfile.farm_acres} acres` : ""}
                    </Text>
                    {activeProfile.phone ? (
                      <Text style={styles.miniMeta}>📞 {activeProfile.phone}</Text>
                    ) : null}
                  </View>
                </View>

                {activeProfile.preferred_crops?.length ? (
                  <View style={[styles.rowGapTight, { flexWrap: "wrap", marginTop: 10 }]}>
                    {activeProfile.preferred_crops.map((cid) => (
                      <View key={cid} style={[styles.badge, styles.readyBadge]}>
                        <Text style={[styles.badgeText, styles.readyText]}>
                          {getCropMeta(cid).icon} {cid.replace("_", " ").toUpperCase()}
                        </Text>
                      </View>
                    ))}
                    {activeProfile.prefer_organic ? (
                      <View style={[styles.badge, styles.organicBadge]}>
                        <Text style={[styles.badgeText, styles.organicText]}>
                          🌿 ORGANIC FIRST
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <View style={[styles.rowGap, { marginTop: 12 }]}>
                  <TouchableOpacity
                    style={[styles.secondaryBtnSmall, { flex: 1, alignItems: "center" }]}
                    onPress={() => {
                      hydrateFormFromProfile(activeProfile);
                      setEditingProfile(true);
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>Edit Profile</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { flex: 1, marginTop: 0, paddingVertical: 8 }]}
                    onPress={() => {
                      setActiveProfile(null);
                      setEditingProfile(false);
                      setCoinMode("none");
                      setScanHistory([]);
                      setScanSummary({
                        total_scans: 0,
                        recurring_count: 0,
                        recurring_diseases: [],
                      });
                    }}
                  >
                    <Text style={styles.outlineBtnText}>Switch Account</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.walletHeroCard}>
                <Text style={styles.walletHeroEyebrow}>
                  {rewardsCfg.coin_name.toUpperCase()} BALANCE
                </Text>
                <View style={styles.rowBetween}>
                  <Text style={styles.walletBalanceBig}>🪙 {coinBalance}</Text>
                  <View style={styles.walletValuePill}>
                    <Text style={styles.walletValueText}>
                      = ₹{coinBalance * coinValueInr} value
                    </Text>
                  </View>
                </View>

                <View style={[styles.rowGap, { marginTop: 12 }]}>
                  <View style={styles.walletMiniStat}>
                    <Text style={styles.walletMiniNum}>
                      {activeProfile.total_earned_coins || 0}
                    </Text>
                    <Text style={styles.walletMiniLabel}>Earned</Text>
                  </View>
                  <View style={styles.walletMiniStat}>
                    <Text style={styles.walletMiniNum}>
                      {activeProfile.total_redeemed_coins || 0}
                    </Text>
                    <Text style={styles.walletMiniLabel}>Redeemed</Text>
                  </View>
                  <View style={styles.walletMiniStat}>
                    <Text style={styles.walletMiniNum}>
                      ₹{activeProfile.total_spent_inr || 0}
                    </Text>
                    <Text style={styles.walletMiniLabel}>Spent</Text>
                  </View>
                </View>

                <View style={{ marginTop: 14 }}>
                  <View style={[styles.rowBetween, { marginBottom: 4 }]}>
                    <Text style={styles.walletProgressLabel}>
                      {coinBalance >= minRedeemCoins
                        ? "Checkout Discount Unlocked!"
                        : `Discount Unlock (${coinBalance}/${minRedeemCoins})`}
                    </Text>
                    <Text style={styles.walletProgressLabel}>
                      {Math.round(unlockRatio * 100)}%
                    </Text>
                  </View>
                  {renderProgressBar(unlockRatio, "#FBBF24", "rgba(255,255,255,0.22)", 6)}
                </View>

                {cheapestCoinProduct ? (
                  <View style={{ marginTop: 12 }}>
                    <View style={[styles.rowBetween, { marginBottom: 4 }]}>
                      <Text style={styles.walletProgressLabel}>
                        Free Medicine Goal: {cheapestCoinProduct.name.split(" (")[0]}
                      </Text>
                      <Text style={styles.walletProgressLabel}>
                        {coinBalance}/{cheapestCost}
                      </Text>
                    </View>
                    {renderProgressBar(goalRatio, "#4ADE80", "rgba(255,255,255,0.22)", 6)}
                  </View>
                ) : null}

                <TouchableOpacity
                  style={styles.goldBtn}
                  onPress={() => {
                    setAffordableOnly(false);
                    setStoreScope("all");
                    setScreen("store");
                  }}
                >
                  <Text style={styles.goldBtnText}>Browse Coin-Redeemable Remedies →</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.card}>
                <View style={[styles.rowBetween, { marginBottom: 6 }]}>
                  <Text style={styles.subSectionTitle}>
                    {t.scanHistory} ({scanSummary.total_scans || 0})
                  </Text>
                  <TouchableOpacity onPress={() => loadScans(activeProfile.user_id)}>
                    <Text style={styles.linkText}>Refresh ↻</Text>
                  </TouchableOpacity>
                </View>

                {scanSummary.recurring_diseases?.length > 0 ? (
                  <View style={{ marginBottom: 10 }}>
                    <Text style={styles.inputLabel}>{t.recurringDiseases}</Text>
                    <View style={[styles.rowGapTight, { flexWrap: "wrap" }]}>
                      {scanSummary.recurring_diseases.map((rec) => {
                        const isRecurring = rec.count >= 2;
                        const labelText =
                          lang === "ml" && rec.display_label_ml
                            ? rec.display_label_ml
                            : rec.display_label;
                        return (
                          <View
                            key={`${rec.crop}-${rec.label}`}
                            style={[
                              styles.recChip,
                              isRecurring ? styles.recChipWarn : styles.recChipNormal,
                            ]}
                          >
                            <Text
                              style={[
                                styles.recChipText,
                                isRecurring ? styles.recChipWarnText : styles.recChipNormalText,
                              ]}
                            >
                              {getCropMeta(rec.crop).icon} {labelText} ×{rec.count}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                ) : null}

                {loadingScans ? (
                  <ActivityIndicator color="#1F6E43" style={{ marginVertical: 10 }} />
                ) : null}

                {!loadingScans && scanHistory.length === 0 ? (
                  <Text style={styles.metaText}>{t.noScans}</Text>
                ) : (
                  scanHistory.slice(0, 15).map((sc) => {
                    const cropNameTxt =
                      lang === "ml" && sc.crop_name_ml ? sc.crop_name_ml : sc.crop_name;
                    const diagTxt =
                      lang === "ml" && sc.display_label_ml
                        ? sc.display_label_ml
                        : sc.display_label;
                    return (
                      <View key={sc.scan_id} style={styles.scanRow}>
                        <TouchableOpacity
                          style={{ flex: 1, paddingRight: 8 }}
                          onPress={() => {
                            const matched = crops.find((c) => c.id === sc.crop);
                            if (matched) setSelectedCrop(matched);
                            setStoreScope("selected");
                            setStoreSearch(sc.display_label || "");
                            setScreen("store");
                          }}
                        >
                          <Text style={styles.ledgerReason}>
                            {getCropMeta(sc.crop).icon} {diagTxt}
                          </Text>
                          <Text style={styles.miniMeta}>
                            {cropNameTxt} • {formatPercent(sc.confidence)} •{" "}
                            {formatDateTime(sc.timestamp)}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.scanDeleteBtn}
                          onPress={() => handleDeleteScan(sc.scan_id)}
                        >
                          <Text style={styles.scanDeleteText}>×</Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })
                )}
              </View>

              <View style={styles.card}>
                <Text style={styles.subSectionTitle}>Coin Activity Ledger</Text>
                {!activeProfile.coin_history?.length ? (
                  <Text style={styles.metaText}>No coin activity yet.</Text>
                ) : (
                  activeProfile.coin_history.map((ev) => {
                    const isPositive = Number(ev.amount) >= 0;
                    return (
                      <View key={ev.id} style={styles.ledgerRow}>
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={styles.ledgerReason}>{ev.reason}</Text>
                          <Text style={styles.miniMeta}>
                            {formatShortDate(ev.created_at)} • Balance: {ev.balance_after}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.ledgerAmt,
                            isPositive ? styles.ledgerPlus : styles.ledgerMinus,
                          ]}
                        >
                          {isPositive ? `+${ev.amount}` : ev.amount} 🪙
                        </Text>
                      </View>
                    );
                  })
                )}
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#123524" />
      <View style={styles.header}>
        <View style={{ flex: 1, paddingRight: 6 }}>
          <Text style={styles.brand} numberOfLines={1}>
            Cacao Guard
          </Text>
          <Text style={styles.brandSub} numberOfLines={1}>
            {activeProfile ? activeProfile.name : "Farmer"} •{" "}
            {selectedCrop ? cropDisplayName(selectedCrop) : "Select crop"}
          </Text>
        </View>
        <View style={styles.rowGapTight}>
          <View style={styles.langToggle}>
            <TouchableOpacity
              style={[styles.langSeg, lang === "en" && styles.langSegActive]}
              onPress={() => toggleLang("en")}
            >
              <Text style={[styles.langSegText, lang === "en" && styles.langSegTextActive]}>
                EN
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.langSeg, lang === "ml" && styles.langSegActive]}
              onPress={() => toggleLang("ml")}
            >
              <Text style={[styles.langSegText, lang === "ml" && styles.langSegTextActive]}>
                മല
              </Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.coinHeaderPill} onPress={() => setScreen("profile")}>
            <Text style={styles.coinHeaderText}>🪙 {activeProfile ? coinBalance : "Join"}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.cartHeaderBtn} onPress={() => setScreen("cart")}>
            <Text style={styles.cartHeaderText}>🛒 {cartCount}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.body}>
        {screen === "crops" && renderHome()}
        {screen === "scan" && renderScan()}
        {screen === "diagnosis" && renderDiagnosis()}
        {screen === "store" && renderStore()}
        {screen === "cart" && renderCart()}
        {screen === "orders" && renderOrders()}
        {screen === "profile" && renderProfile()}
      </View>

      <View style={styles.tabBar}>
        {[
          { key: "crops", label: t.tabHome, icon: "🏠" },
          { key: "scan", label: t.tabScan, icon: "📷" },
          { key: "store", label: t.tabStore, icon: "🛍️" },
          { key: "orders", label: t.tabOrders, icon: "📦" },
          { key: "profile", label: t.tabProfile, icon: "👤" },
        ].map((tab) => {
          const active = screen === tab.key || (tab.key === "scan" && screen === "diagnosis");
          return (
            <TouchableOpacity
              key={tab.key}
              style={styles.tabItem}
              onPress={() => setScreen(tab.key)}
            >
              {active ? <View style={styles.tabIndicator} /> : null}
              <Text style={styles.tabIcon}>{tab.icon}</Text>
              <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#123524" },
  header: {
    paddingTop: STATUS_TOP_PAD + 10,
    paddingBottom: 11,
    paddingHorizontal: 12,
    backgroundColor: "#123524",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  brand: { color: "#FFFFFF", fontSize: 17, fontWeight: "800", letterSpacing: 0.2 },
  brandSub: { color: "#BBF7D0", fontSize: 11, marginTop: 1 },
  langToggle: {
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 16,
    padding: 2,
  },
  langSeg: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 14,
  },
  langSegActive: { backgroundColor: "#FBBF24" },
  langSegText: { color: "#E2F8EA", fontSize: 10, fontWeight: "800" },
  langSegTextActive: { color: "#451A03" },
  coinHeaderPill: {
    backgroundColor: "#FEF3C7",
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 18,
  },
  coinHeaderText: { color: "#92400E", fontWeight: "800", fontSize: 11 },
  cartHeaderBtn: {
    backgroundColor: "#1F6E43",
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 18,
  },
  cartHeaderText: { color: "#FFFFFF", fontWeight: "700", fontSize: 11 },
  body: { flex: 1, backgroundColor: "#F3F6F2" },
  content: { padding: 14, paddingBottom: 32 },

  heroCard: {
    backgroundColor: "#14452F",
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  heroEyebrow: { color: "#86EFAC", fontSize: 10, fontWeight: "800", letterSpacing: 0.8 },
  heroTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "800", marginTop: 3 },
  heroSub: { color: "#DCFCE7", fontSize: 12, marginTop: 4, lineHeight: 17 },
  heroIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroPrimaryBtn: {
    flex: 1.2,
    backgroundColor: "#FFFFFF",
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
  },
  heroPrimaryText: { color: "#123524", fontWeight: "800", fontSize: 13 },
  heroGhostBtn: {
    flex: 1,
    backgroundColor: "rgba(251,191,36,0.22)",
    borderWidth: 1,
    borderColor: "#FBBF24",
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
  },
  heroGhostText: { color: "#FEF3C7", fontWeight: "800", fontSize: 13 },
  heroProgressWrap: { marginTop: 14 },
  heroProgressLabel: { color: "#E2F8EA", fontSize: 11, fontWeight: "600" },

  statsRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  statTile: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E5ECE6",
  },
  statNum: { fontSize: 18, fontWeight: "800", color: "#123524" },
  statLabel: { fontSize: 11, color: "#4B5563", marginTop: 2, fontWeight: "600" },

  cropGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 14 },
  cropGridCard: {
    width: "48.4%",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E5ECE6",
    elevation: 1,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  cropGridCardSelected: { borderColor: "#1F6E43", borderWidth: 2, backgroundColor: "#F7FCF8" },
  cropIconBubble: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  cropCardTitle: { fontSize: 15, fontWeight: "800", color: "#111827", marginTop: 9 },
  cropCardTag: { fontSize: 11, color: "#6B7280", marginTop: 2, marginBottom: 3 },
  cropMiniPrimary: {
    flex: 1,
    backgroundColor: "#123524",
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: "center",
  },
  cropMiniPrimaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  cropMiniSecondary: {
    flex: 1,
    backgroundColor: "#EAF7EE",
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: "center",
  },
  cropMiniSecondaryText: { color: "#14532D", fontSize: 12, fontWeight: "700" },

  rewardStrip: {
    backgroundColor: "#FFFBEB",
    borderColor: "#FCD34D",
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
  },
  rewardStripTitle: { fontSize: 14, fontWeight: "800", color: "#92400E" },
  rewardStripLink: { fontSize: 12, fontWeight: "800", color: "#B45309" },
  rewardStepsRow: { flexDirection: "row", gap: 6, marginTop: 10 },
  rewardStepBox: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: "center",
  },
  rewardStepIcon: { fontSize: 16 },
  rewardStepText: { fontSize: 11, fontWeight: "700", color: "#78350F", marginTop: 3 },

  listenBtn: {
    backgroundColor: "#DCFCE7",
    borderWidth: 1,
    borderColor: "#1F6E43",
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: 20,
  },
  listenBtnActive: { backgroundColor: "#FEE2E2", borderColor: "#991B1B" },
  listenBtnText: { color: "#123524", fontSize: 12, fontWeight: "800" },
  listenBtnTextActive: { color: "#991B1B" },
  ttsNoticeBox: {
    backgroundColor: "#EFF6FF",
    borderColor: "#93C5FD",
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  ttsNoticeText: { fontSize: 11, color: "#1E40AF", lineHeight: 16 },
  scanSavedPill: {
    marginTop: 10,
    fontSize: 11,
    fontWeight: "700",
    color: "#166534",
  },

  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D1DDD4",
    paddingHorizontal: 10,
    marginBottom: 10,
  },
  searchIcon: { fontSize: 14, marginRight: 6 },
  searchInput: {
    flex: 1,
    paddingVertical: 9,
    fontSize: 13,
    color: "#111827",
  },
  searchClearBtn: { paddingHorizontal: 6, paddingVertical: 4 },
  searchClearText: { fontSize: 18, fontWeight: "800", color: "#6B7280" },

  prodThumbFallback: {
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
  },
  prodThumbCorner: {
    position: "absolute",
    bottom: -3,
    right: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
  },
  prodThumbCornerText: { fontSize: 9 },

  sectionTitle: { fontSize: 19, fontWeight: "800", color: "#123524", marginBottom: 3 },
  subSectionTitle: { fontSize: 15, fontWeight: "800", color: "#123524", marginBottom: 8 },
  subtitle: { fontSize: 12, color: "#4B5563", marginBottom: 10 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E5ECE6",
  },
  productCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 15,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E5ECE6",
    elevation: 1,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  goldOrderCard: { backgroundColor: "#FFFBEB", borderColor: "#F59E0B", borderWidth: 1.5 },
  cardTitle: { fontSize: 16, fontWeight: "800", color: "#111827" },
  productTitle: { fontSize: 15, fontWeight: "800", color: "#111827", flexShrink: 1 },
  diagnosisTitle: { fontSize: 22, fontWeight: "800", color: "#123524", marginTop: 6 },
  confidenceText: { fontSize: 13, fontWeight: "800" },
  gateStatusText: { fontSize: 11, fontWeight: "700", marginTop: 6 },
  gateVerifiedText: { fontSize: 11, fontWeight: "700", color: "#166534", marginTop: 4 },
  adviceBox: { backgroundColor: "#F0FDF4", borderRadius: 10, padding: 10, marginTop: 12 },
  adviceHeading: { fontSize: 12, fontWeight: "800", color: "#166534", marginBottom: 3 },
  adviceText: { fontSize: 13, color: "#1F2937", lineHeight: 19 },
  dosageBox: {
    backgroundColor: "#F3F6F2",
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 9,
    marginTop: 9,
  },
  dosageText: { fontSize: 12, color: "#1F2937", fontWeight: "600", lineHeight: 17 },
  vendorText: { fontSize: 11, color: "#6B7280", marginTop: 4 },
  metaText: { fontSize: 13, color: "#4B5563", marginTop: 2 },
  miniMeta: { fontSize: 11, color: "#6B7280" },
  miniMetaBold: { fontSize: 11, color: "#111827", fontWeight: "800" },
  miniMetaHint: { fontSize: 11, color: "#92400E", marginTop: 4 },
  metaBold: { fontSize: 13, color: "#111827", fontWeight: "800" },
  priceText: { fontSize: 19, fontWeight: "800", color: "#123524" },
  linkText: { color: "#1F6E43", fontWeight: "800", fontSize: 13 },
  earnNote: { fontSize: 12, color: "#B45309", fontWeight: "700", marginTop: 6 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rowGap: { flexDirection: "row", gap: 10, alignItems: "center" },
  rowGapTight: { flexDirection: "row", gap: 5, alignItems: "center" },
  divider: { height: 1, backgroundColor: "#E5E7EB", marginVertical: 10 },

  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: "800" },
  dotBadge: { paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6 },
  dotBadgeText: { fontSize: 9, fontWeight: "800" },
  readyBadge: { backgroundColor: "#DCFCE7" },
  readyText: { color: "#166534" },
  pendingBadge: { backgroundColor: "#FEF3C7" },
  pendingText: { color: "#92400E" },
  organicBadge: { backgroundColor: "#D1FAE5" },
  organicText: { color: "#065F46" },
  chemBadge: { backgroundColor: "#E0E7FF" },
  chemText: { color: "#3730A3" },
  goldBadge: { backgroundColor: "#FDE68A" },
  goldBadgeText: { color: "#78350F" },
  mutedBadge: { backgroundColor: "#E5E7EB" },
  mutedText: { color: "#4B5563" },
  earnChip: { backgroundColor: "#FFFBEB", paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  earnChipText: { fontSize: 10, fontWeight: "800", color: "#B45309" },
  coinPriceTag: { fontSize: 12, fontWeight: "800", color: "#92400E" },

  productCoinMeter: {
    marginTop: 9,
    backgroundColor: "#FFFBEB",
    borderRadius: 9,
    padding: 8,
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  freeWithCoinsText: { fontSize: 12, fontWeight: "800", color: "#166534" },

  storeCoinBanner: {
    backgroundColor: "#451A03",
    borderRadius: 13,
    padding: 12,
    marginBottom: 10,
  },
  storeCoinTitle: { color: "#FDE68A", fontSize: 14, fontWeight: "800" },
  storeCoinSub: { color: "#FEF3C7", fontSize: 11, marginTop: 2 },
  storeCoinArrow: { color: "#FDE68A", fontSize: 20, fontWeight: "800", marginLeft: 8 },

  progressTrack: { width: "100%", borderRadius: 99, overflow: "hidden" },
  progressFill: { borderRadius: 99 },

  viewfinder: {
    height: 270,
    backgroundColor: "#E5ECE6",
    borderRadius: 18,
    overflow: "hidden",
    marginTop: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#D1DDD4",
  },
  viewfinderEmpty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 20 },
  viewfinderTitle: { fontSize: 15, fontWeight: "700", color: "#123524", textAlign: "center" },
  viewfinderHint: { fontSize: 12, color: "#4B5563", marginTop: 3 },
  corner: { position: "absolute", width: 26, height: 26, borderColor: "#1F6E43" },
  cornerTL: { top: 16, left: 16, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 6 },
  cornerTR: { top: 16, right: 16, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 6 },
  cornerBL: { bottom: 16, left: 16, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 6 },
  cornerBR: { bottom: 16, right: 16, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 6 },
  previewImage: { width: "100%", height: "100%" },
  resultThumb: { width: "100%", height: 185, borderRadius: 14, marginBottom: 12 },
  tipsRow: { flexDirection: "row", justifyContent: "center", gap: 8, marginBottom: 12 },
  tipPill: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: "700",
    color: "#374151",
  },

  warnBox: {
    backgroundColor: "#FFFBEB",
    borderColor: "#F59E0B",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  warnTitle: { fontSize: 13, fontWeight: "800", color: "#92400E", marginBottom: 3 },
  warnText: { fontSize: 12, color: "#78350F" },

  primaryBtn: {
    backgroundColor: "#123524",
    paddingVertical: 14,
    borderRadius: 11,
    alignItems: "center",
    marginTop: 12,
  },
  primaryBtnSmall: {
    backgroundColor: "#123524",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 9,
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  goldBtn: {
    backgroundColor: "#FBBF24",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 14,
  },
  goldBtnText: { color: "#451A03", fontWeight: "800", fontSize: 13 },
  secondaryBtn: {
    backgroundColor: "#DCFCE7",
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: "center",
  },
  secondaryBtnSmall: {
    backgroundColor: "#DCFCE7",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 9,
  },
  secondaryBtnText: { color: "#14532D", fontWeight: "800", fontSize: 13 },
  outlineBtn: {
    borderWidth: 1,
    borderColor: "#123524",
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 8,
  },
  outlineBtnText: { color: "#123524", fontWeight: "800", fontSize: 13 },
  disabledBtn: { opacity: 0.45 },

  chipRow: { flexDirection: "row", gap: 8, paddingVertical: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: "#E5ECE6" },
  chipActive: { backgroundColor: "#123524" },
  chipGoldActive: { backgroundColor: "#FBBF24" },
  chipText: { fontSize: 12, fontWeight: "700", color: "#374151" },
  chipTextActive: { color: "#FFFFFF" },
  chipGoldText: { color: "#451A03" },

  recChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  recChipWarn: { backgroundColor: "#FEF3C7", borderWidth: 1, borderColor: "#F59E0B" },
  recChipNormal: { backgroundColor: "#DCFCE7" },
  recChipText: { fontSize: 11, fontWeight: "800" },
  recChipWarnText: { color: "#92400E" },
  recChipNormalText: { color: "#166534" },

  scanRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  scanDeleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
  },
  scanDeleteText: { color: "#991B1B", fontSize: 16, fontWeight: "800", lineHeight: 18 },

  coinCheckoutCard: {
    backgroundColor: "#FFFBEB",
    borderColor: "#F59E0B",
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
    marginBottom: 12,
  },
  coinCheckoutTitle: { fontSize: 14, fontWeight: "800", color: "#78350F" },
  coinCheckoutBal: { fontSize: 13, fontWeight: "800", color: "#B45309" },
  coinOptionBtn: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#D97706",
    backgroundColor: "#FFFFFF",
  },
  coinOptionActive: { backgroundColor: "#78350F", borderColor: "#78350F" },
  coinOptionGoldActive: { backgroundColor: "#FBBF24", borderColor: "#D97706" },
  coinOptionText: { fontSize: 12, fontWeight: "700", color: "#78350F" },
  coinOptionTextActive: { color: "#FFFFFF" },
  coinOptionGoldText: { color: "#451A03" },

  qtyBox: { flexDirection: "row", alignItems: "center", gap: 8 },
  qtyBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyText: { fontSize: 17, fontWeight: "800", color: "#14532D" },
  qtyNum: { fontSize: 15, fontWeight: "800", minWidth: 18, textAlign: "center" },

  inputLabel: { fontSize: 12, fontWeight: "700", color: "#374151", marginTop: 8, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: "#D1DDD4",
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 6,
    backgroundColor: "#F9FBF9",
    color: "#111827",
  },
  toggleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 11,
    borderRadius: 10,
    backgroundColor: "#F3F4F6",
    marginTop: 6,
  },
  toggleRowActive: { backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#86EFAC" },
  toggleText: { fontSize: 12, fontWeight: "700", color: "#1F2937", flex: 1, paddingRight: 8 },

  walletHeroCard: {
    backgroundColor: "#3B1E08",
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
  },
  walletHeroEyebrow: { color: "#FCD34D", fontSize: 10, fontWeight: "800", letterSpacing: 0.9 },
  walletHeroTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "800", marginTop: 3 },
  walletHeroSub: { color: "#FEF3C7", fontSize: 12, marginTop: 4, lineHeight: 18 },
  walletBalanceBig: { color: "#FDE68A", fontSize: 32, fontWeight: "800", marginTop: 4 },
  walletValuePill: {
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  walletValueText: { color: "#FEF3C7", fontSize: 12, fontWeight: "700" },
  walletMiniStat: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: "center",
  },
  walletMiniNum: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  walletMiniLabel: { color: "#FDE68A", fontSize: 10, marginTop: 1, fontWeight: "600" },
  walletProgressLabel: { color: "#FEF3C7", fontSize: 11, fontWeight: "600" },

  avatarLarge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLargeText: { color: "#FFFFFF", fontSize: 19, fontWeight: "800" },
  avatarSmall: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarSmallText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  savedProfRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  ledgerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  ledgerReason: { fontSize: 13, fontWeight: "600", color: "#1F2937" },
  ledgerAmt: { fontSize: 14, fontWeight: "800" },
  ledgerPlus: { color: "#166534" },
  ledgerMinus: { color: "#B45309" },

  tabBar: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E5ECE6",
    paddingTop: 6,
    paddingBottom: Platform.OS === "android" ? 10 : 18,
  },
  tabItem: { flex: 1, alignItems: "center", paddingTop: 2, position: "relative" },
  tabIndicator: {
    position: "absolute",
    top: -6,
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#1F6E43",
  },
  tabIcon: { fontSize: 17 },
  tabText: { fontSize: 10, fontWeight: "600", color: "#6B7280", marginTop: 2 },
  tabTextActive: { color: "#123524", fontWeight: "800" },
});