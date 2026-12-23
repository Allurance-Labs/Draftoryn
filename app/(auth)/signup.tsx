import { useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Link, useRouter } from "expo-router";
import { useNeonAuth } from "../../src/auth/neonAuth";
import { theme, useTheme } from "../../src/ui/primitives";
import { Icon } from "../../src/ui/components";
import { AuthBrandPanel } from "../../src/ui/AuthBrandPanel";

export default function SignUpScreen() {
  const { width } = useWindowDimensions();
  const isMobile = width < 860;
  const { mode, toggleTheme } = useTheme();
  const { signUpEmail } = useNeonAuth();
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your name, email, and a password (8+ characters).");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setSubmitting(true);
    try {
      await signUpEmail(name.trim() || email.split("@")[0] || "User", email, password);
      router.replace("/(app)/home");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Account creation failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.screen, isMobile && { flexDirection: "column" }]}>
      {!isMobile ? <AuthBrandPanel isSignUp /> : null}
      <View style={[styles.formPanel, isMobile && { padding: 20 }]}>
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={toggleTheme}
            style={styles.themeToggleBtn}
            accessibilityRole="button"
            accessibilityLabel={`Switch to ${mode === "dark" ? "light" : "dark"} mode`}
          >
            <Icon name={mode === "dark" ? "Sun" : "Moon"} size={13} color={theme.text} />
            <Text style={styles.themeToggleText}>
              {mode === "dark" ? "LIGHT" : "DARK"}
            </Text>
          </TouchableOpacity>
        </View>

        {isMobile ? (
          <View style={styles.mobileBrand}>
            <Image
              source={require("../../assets/icon.png")}
              style={styles.brandIcon}
              resizeMode="contain"
            />
            <Text style={styles.brandText}>DRAFTORYN</Text>
          </View>
        ) : null}

        <View style={styles.formInner}>
          <View style={styles.card}>
            <Text style={styles.title}>Create your account</Text>
            <Text style={styles.subtitle}>Powered by Neon Auth (Better Auth)</Text>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <Text style={styles.label}>FULL NAME</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Alex Rivera"
              placeholderTextColor={theme.muted}
              autoComplete="name"
            />

            <Text style={styles.label}>EMAIL</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@company.com"
              placeholderTextColor={theme.muted}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
            />

            <Text style={styles.label}>PASSWORD</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="At least 8 characters"
              placeholderTextColor={theme.muted}
              secureTextEntry
              autoComplete="new-password"
              onSubmitEditing={handleSubmit}
            />

            <TouchableOpacity
              style={[styles.button, submitting && { opacity: 0.7 }]}
              onPress={handleSubmit}
              disabled={submitting}
              accessibilityRole="button"
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.buttonText}>Create Account</Text>
              )}
            </TouchableOpacity>

            <View style={styles.footerRow}>
              <Text style={styles.footerText}>Already have an account? </Text>
              <Link href="/(auth)/login" style={styles.footerLink}>
                Sign in
              </Link>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, flexDirection: "row", backgroundColor: theme.bg },
  formPanel: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, position: "relative" },
  topBar: { position: "absolute", top: 24, right: 28 },
  themeToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.surface,
  },
  themeToggleText: { fontFamily: theme.font.monoMedium, fontSize: 11, letterSpacing: 1, color: theme.text },
  mobileBrand: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, marginBottom: 24 },
  brandIcon: { width: 36, height: 36, borderRadius: 8 },
  brandText: { fontFamily: theme.font.sansBlack, fontSize: 20, letterSpacing: 1.5, color: theme.text },
  formInner: { width: "100%", maxWidth: 420 },
  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 28,
  },
  title: { fontFamily: theme.font.sansBold, fontSize: 22, color: theme.text, marginBottom: 4 },
  subtitle: { fontFamily: theme.font.sans, fontSize: 13, color: theme.muted, marginBottom: 20 },
  errorBox: {
    backgroundColor: "rgba(220, 38, 38, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(220, 38, 38, 0.3)",
    borderRadius: 8,
    padding: 10,
    marginBottom: 14,
  },
  errorText: { fontFamily: theme.font.sans, fontSize: 13, color: "#ef4444" },
  label: {
    fontFamily: theme.font.monoMedium,
    fontSize: 11,
    letterSpacing: 1,
    color: theme.muted,
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    height: 42,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    color: theme.text,
    backgroundColor: theme.bg,
    fontFamily: theme.font.sans,
    fontSize: 14,
  },
  button: {
    height: 44,
    borderRadius: 8,
    backgroundColor: theme.accent,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 22,
  },
  buttonText: { fontFamily: theme.font.sansSemi, fontSize: 14, color: "#FFFFFF" },
  footerRow: { flexDirection: "row", justifyContent: "center", marginTop: 18 },
  footerText: { fontFamily: theme.font.sans, fontSize: 13, color: theme.muted },
  footerLink: { fontFamily: theme.font.sansSemi, fontSize: 13, color: theme.accent },
});
