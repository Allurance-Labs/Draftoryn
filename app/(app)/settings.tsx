import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { useAppUser } from "../../src/auth/neonAuth";
import {
  Button,
  Card,
  Heading,
  SectionLabel,
  theme,
  useTheme,
} from "../../src/ui/primitives";
import { Badge, Dialog, Icon, SegmentedControl } from "../../src/ui/components";
import {
  getUserSettings,
  saveUserSettings,
  type ClientProfile,
  type TesterProfile,
  type ThemeMode,
  type UserExportFormat,
  type UserSettings,
  type AiSettings,
  DEFAULT_AI_SETTINGS,
} from "../../src/lib/userSettings";
import {
  AI_PROVIDERS,
  type AiProviderType,
} from "../../src/engine/ai/providers";
import { testAiConnection, type TestAiResult } from "../../src/data/generate";
import { useSessionTimeout } from "../../src/ui/SessionTimeoutProvider";
import { fetchUserMe, saveOnboardingProgress } from "../../src/data/onboarding";
import {
  validateEmail,
  validatePhone,
} from "../../src/engine/validation";
import {
  updateWorkspace,
  type WorkspaceRecord,
} from "../../src/data/workspaces";
import { listDocuments } from "../../src/data/documents";
import { useWorkspace } from "../../src/context/WorkspaceContext";

type ExportOption = "pdf" | "docx" | "markdown" | "html" | "json";

export default function Settings() {
  const user = useAppUser();
  const { name, email, isLoaded, isSignedIn, signOut } = user;

  const {
    workspaces,
    activeWorkspace,
    setActiveWorkspace,
    createAndSelectWorkspace,
    deleteAndSelectWorkspace,
    reloadWorkspaces,
  } = useWorkspace();

  const [loading, setLoading] = useState<boolean>(true);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [manageOpen, setManageOpen] = useState<boolean>(false);

  const [newWsName, setNewWsName] = useState<string>("");
  const [isCreatingWs, setIsCreatingWs] = useState<boolean>(false);
  const [editingWsId, setEditingWsId] = useState<string | null>(null);
  const [editingWsName, setEditingWsName] = useState<string>("");
  const [deleteWsTarget, setDeleteWsTarget] = useState<WorkspaceRecord | null>(null);
  const [deleteTargetDocCount, setDeleteTargetDocCount] = useState<number | null>(null);
  const [isDeletingWs, setIsDeletingWs] = useState<boolean>(false);

  const { mode: currentThemeMode, setMode: setCurrentThemeMode } = useTheme();
  const { triggerTestWarning } = useSessionTimeout();
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState<number>(15);

  const [exportFormat, setExportFormat] = useState<ExportOption>("pdf");
  const [compactLists, setCompactLists] = useState<boolean>(false);

  const [testerProfile, setTesterProfile] = useState<TesterProfile>({
    providerName: "",
    providerContactName: "",
    providerContactEmail: "",
    providerDepartment: "",
    providerPhone: "",
  });

  const [clientProfile, setClientProfile] = useState<ClientProfile>({
    clientName: "",
    clientContactName: "",
    clientContactEmail: "",
    clientDepartment: "",
    clientPhone: "",
    authorizedBy: "",
  });

  const [aiSettings, setAiSettings] = useState<AiSettings>(DEFAULT_AI_SETTINGS);
  const [activeAiTab, setActiveAiTab] = useState<AiProviderType>("openai");
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [testingAi, setTestingAi] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<TestAiResult | null>(null);

  // Load persisted settings (with local fallback)
  useEffect(() => {
    let mounted = true;
    getUserSettings(user).then((s) => {
      if (!mounted) return;
      setExportFormat((s.defaultExportFormat as ExportOption) || "pdf");
      setCompactLists(Boolean(s.compactLists));
      if (s.sessionTimeoutMinutes) setSessionTimeoutMinutes(s.sessionTimeoutMinutes);
      setTesterProfile(s.testerProfile);
      setClientProfile(s.clientProfile);
      if (s.aiSettings) {
        setAiSettings(s.aiSettings);
        if (s.aiSettings.defaultProvider) {
          setActiveAiTab(s.aiSettings.defaultProvider);
        }
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
    };
  }, [user.userId, user.isSignedIn, user.isLoaded]);

  const updateAiSetting = (patch: Partial<AiSettings>) => {
    setAiSettings((prev) => {
      const next = { ...prev, ...patch };
      saveUserSettings({ aiSettings: next }, user).catch(console.error);
      return next;
    });
  };

  const [savedModelModal, setSavedModelModal] = useState<{ open: boolean; model: string; providerName: string }>({
    open: false,
    model: "",
    providerName: "",
  });

  const handleSaveModel = (modelToSave?: string) => {
    const model = (modelToSave !== undefined ? modelToSave : (
      activeAiTab === "openai" ? (aiSettings.openaiModel || AI_PROVIDERS.openai.defaultModel) :
      activeAiTab === "anthropic" ? (aiSettings.anthropicModel || AI_PROVIDERS.anthropic.defaultModel) :
      activeAiTab === "groq" ? (aiSettings.groqModel || AI_PROVIDERS.groq.defaultModel) :
      (aiSettings.geminiModel || AI_PROVIDERS.gemini.defaultModel)
    )).trim();

    const patch =
      activeAiTab === "openai" ? { openaiModel: model } :
      activeAiTab === "anthropic" ? { anthropicModel: model } :
      activeAiTab === "groq" ? { groqModel: model } :
      { geminiModel: model };

    updateAiSetting(patch);
    setSavedModelModal({
      open: true,
      model,
      providerName: AI_PROVIDERS[activeAiTab].name,
    });
  };

  const handleTestAi = async () => {
    setTestingAi(true);
    setTestResult(null);
    try {
      const key =
        activeAiTab === "openai"
          ? aiSettings.openaiApiKey
          : activeAiTab === "anthropic"
          ? aiSettings.anthropicApiKey
          : activeAiTab === "groq"
          ? aiSettings.groqApiKey
          : aiSettings.geminiApiKey;
      const model =
        activeAiTab === "openai"
          ? aiSettings.openaiModel
          : activeAiTab === "anthropic"
          ? aiSettings.anthropicModel
          : activeAiTab === "groq"
          ? aiSettings.groqModel
          : aiSettings.geminiModel;

      const res = await testAiConnection(activeAiTab, user.getToken, key, model);
      setTestResult(res);
    } catch (e) {
      setTestResult({
        success: false,
        provider: activeAiTab,
        error: e instanceof Error ? e.message : "Connection test failed.",
      });
    } finally {
      setTestingAi(false);
    }
  };

  const [wsCreateError, setWsCreateError] = useState<string | null>(null);
  const [wsRenameError, setWsRenameError] = useState<string | null>(null);
  const [wsDeleteError, setWsDeleteError] = useState<string | null>(null);

  const handleCreateNewWorkspace = async () => {
    const trimmed = newWsName.trim();
    if (!trimmed || isCreatingWs) return;
    setIsCreatingWs(true);
    setWsCreateError(null);
    try {
      await createAndSelectWorkspace(trimmed);
      setNewWsName("");
      showSavedFeedback();
    } catch (e) {
      console.error("Failed to create workspace:", e);
      setWsCreateError(e instanceof Error ? e.message : "Failed to create workspace.");
    } finally {
      setIsCreatingWs(false);
    }
  };

  const handleUpdateWorkspace = async (id: string) => {
    const trimmed = editingWsName.trim();
    if (!trimmed) return;
    setWsRenameError(null);
    try {
      await updateWorkspace(user, id, { name: trimmed });
      setEditingWsId(null);
      await reloadWorkspaces();
      showSavedFeedback();
    } catch (e) {
      console.error("Failed to update workspace:", e);
      setWsRenameError(e instanceof Error ? e.message : "Failed to update workspace name.");
    }
  };

  const handleSelectActiveWorkspace = async (w: WorkspaceRecord) => {
    try {
      await setActiveWorkspace(w);
      showSavedFeedback();
    } catch (e) {
      console.error("Failed to set active workspace:", e);
    }
  };

  const handleConfirmDeleteWorkspace = async () => {
    if (!deleteWsTarget || isDeletingWs) return;
    if (workspaces.length <= 1) return;
    setIsDeletingWs(true);
    setWsDeleteError(null);
    try {
      await deleteAndSelectWorkspace(deleteWsTarget.id);
      setDeleteWsTarget(null);
      setDeleteTargetDocCount(null);
      showSavedFeedback();
    } catch (e) {
      console.error("Failed to delete workspace:", e);
      setWsDeleteError(e instanceof Error ? e.message : "Failed to delete workspace.");
    } finally {
      setIsDeletingWs(false);
    }
  };

  const handleExportFormatChange = async (format: ExportOption) => {
    setExportFormat(format);
    try {
      await saveUserSettings({ defaultExportFormat: format as UserExportFormat }, user);
      showSavedFeedback();
    } catch (err) {
      console.error("Failed to save export format:", err);
    }
  };

  const handleCompactToggle = async () => {
    const next = !compactLists;
    setCompactLists(next);
    try {
      await saveUserSettings({ compactLists: next }, user);
      showSavedFeedback();
    } catch (err) {
      console.error("Failed to save compact toggle:", err);
    }
  };

  const handleThemeChange = async (newMode: ThemeMode) => {
    setCurrentThemeMode(newMode);
    try {
      await saveUserSettings({ themeMode: newMode }, user);
      showSavedFeedback();
    } catch (err) {
      console.error("Failed to save theme mode:", err);
    }
  };

  const handleTimeoutChange = async (minsStr: string) => {
    const mins = parseInt(minsStr, 10) || 15;
    setSessionTimeoutMinutes(mins);
    try {
      await saveUserSettings({ sessionTimeoutMinutes: mins }, user);
      showSavedFeedback();
    } catch (err) {
      console.error("Failed to save timeout:", err);
    }
  };

  const handleSaveProfiles = async () => {
    setSaveStatus("saving");
    try {
      if (activeWorkspace?.name) {
        await saveOnboardingProgress(user, {
          workspaceName: activeWorkspace.name,
        });
      }
      await saveUserSettings({
        defaultExportFormat: exportFormat as UserExportFormat,
        compactLists,
        themeMode: currentThemeMode,
        sessionTimeoutMinutes,
        testerProfile,
        clientProfile,
        aiSettings,
      }, user);
      setSaveStatus("saved");
      setTimeout(() => setSaveStatus("idle"), 2500);
    } catch (err) {
      console.error("Failed to save profiles to Neon:", err);
      setSaveStatus("idle");
    }
  };

  const showSavedFeedback = () => {
    setSaveStatus("saved");
    setTimeout(() => setSaveStatus("idle"), 3500);
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace("/(auth)/login");
  };

  const displayName = name ?? "Draftoryn user";
  const displayEmail = email ?? "No email on file";

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView style={styles.screen} contentContainerStyle={styles.body}>
      <View style={styles.headerRow}>
        <Heading level={2} style={styles.title}>
          Settings
        </Heading>
        {saveStatus === "saving" ? (
          <View style={styles.saveBadge}>
            <ActivityIndicator size="small" color={theme.accent} />
            <Text style={styles.saveBadgeText}>Saving…</Text>
          </View>
        ) : saveStatus === "saved" ? (
          <View style={[styles.saveBadge, styles.saveBadgeSuccess]}>
            <Icon name="Check" size={14} color={theme.ok} />
            <Text style={[styles.saveBadgeText, { color: theme.ok }]}>Saved</Text>
          </View>
        ) : null}
      </View>

      {!isLoaded || loading ? (
        <Card>
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={theme.accent} />
            <Text style={styles.muted}>Loading your preferences and profile data…</Text>
          </View>
        </Card>
      ) : !isSignedIn ? (
        <Card>
          <Text style={styles.muted}>You are not signed in.</Text>
          <Button
            label="Sign in"
            variant="secondary"
            onPress={() => router.replace("/(auth)/login")}
          />
        </Card>
      ) : (
        <>
          {/* Account */}
          <SectionLabel>Account</SectionLabel>
          <Card>
            <View style={styles.accountRow}>
              <View style={styles.avatar}>
                <Icon name="User" size={26} color={theme.accent} strokeWidth={1.5} />
              </View>
              <View style={styles.accountMeta}>
                <Text style={styles.accountName}>{displayName}</Text>
                <Text style={styles.accountEmail}>{displayEmail}</Text>
              </View>
            </View>
            <Button
              label="Manage account"
              variant="secondary"
              onPress={() => setManageOpen(true)}
              style={styles.actionButton}
            />
          </Card>

          {/* Workspaces */}
          <SectionLabel>Workspaces</SectionLabel>
          <Card>
            <View style={styles.workspaceRow}>
              <View style={styles.workspaceIconWrap}>
                <Icon name="Database" size={20} color={theme.accent} />
              </View>
              <View style={styles.workspaceMeta}>
                <Text style={styles.workspaceName}>Workspaces</Text>
                <View style={styles.neonSyncRow}>
                  <View style={styles.neonDot} />
                  <Text style={styles.neonSyncText}>Isolate documents and specifications across projects</Text>
                </View>
              </View>
            </View>

            <View style={{ marginTop: 16, gap: 10 }}>
              {workspaces.map((w) => {
                const isActive = activeWorkspace ? activeWorkspace.id === w.id : Boolean(w.isDefault);
                const isEditing = editingWsId === w.id;
                return (
                  <View key={w.id} style={[styles.wsItemCard, isActive && styles.wsItemCardActive]}>
                    {isEditing ? (
                      <View style={{ gap: 8 }}>
                        <TextInput
                          style={styles.textInput}
                          value={editingWsName}
                          onChangeText={setEditingWsName}
                          placeholder="Workspace Name"
                          placeholderTextColor={theme.muted}
                          autoFocus
                        />
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <Button
                            label="Save"
                            variant="primary"
                            onPress={() => handleUpdateWorkspace(w.id)}
                            style={{ minWidth: 70 }}
                          />
                          <Button
                            label="Cancel"
                            variant="secondary"
                            onPress={() => {
                              setEditingWsId(null);
                              setWsRenameError(null);
                            }}
                            style={{ minWidth: 70 }}
                          />
                        </View>
                        {wsRenameError ? <Text style={styles.fieldError}>{wsRenameError}</Text> : null}
                      </View>
                    ) : (
                      <View style={styles.wsItemContent}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                            <Text style={styles.wsItemTitle} numberOfLines={1}>{w.name}</Text>
                            {isActive && (
                              <View style={styles.wsActivePill}>
                                <Text style={styles.wsActivePillText}>ACTIVE</Text>
                              </View>
                            )}
                            {w.isDefault && !isActive && (
                              <View style={[styles.wsActivePill, { backgroundColor: theme.surface2 }]}>
                                <Text style={[styles.wsActivePillText, { color: theme.muted }]}>DEFAULT</Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.wsItemSlug}>Workspace</Text>
                        </View>

                        <View style={styles.wsItemActions}>
                          {!isActive && (
                            <Button
                              label="Make Active"
                              variant="secondary"
                              onPress={() => handleSelectActiveWorkspace(w)}
                              style={styles.wsActionBtn}
                            />
                          )}
                          <Button
                            label="Rename"
                            variant="ghost"
                            onPress={() => {
                              setEditingWsId(w.id);
                              setEditingWsName(w.name);
                              setWsRenameError(null);
                            }}
                            style={styles.wsActionBtn}
                          />
                          {workspaces.length > 1 && (
                            <Button
                              label="Delete"
                              variant="danger"
                              onPress={() => {
                                setDeleteWsTarget(w);
                                setDeleteTargetDocCount(null);
                                setWsDeleteError(null);
                                listDocuments(user, w.id)
                                  .then((docs) => setDeleteTargetDocCount(docs.length))
                                  .catch(() => setDeleteTargetDocCount(0));
                              }}
                              style={styles.wsActionBtn}
                            />
                          )}
                        </View>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>

            {/* Create New Workspace */}
            <View style={styles.createWsBox}>
              <Text style={styles.createWsTitle}>Create Workspace</Text>
              <View style={styles.createWsRow}>
                <TextInput
                  style={[styles.textInput, { flex: 1 }]}
                  value={newWsName}
                  onChangeText={setNewWsName}
                  placeholder="New workspace name…"
                  placeholderTextColor={theme.muted}
                />
                <Button
                  label={isCreatingWs ? "Creating…" : "Create Workspace"}
                  variant="primary"
                  onPress={handleCreateNewWorkspace}
                  disabled={!newWsName.trim() || isCreatingWs}
                />
              </View>
              {wsCreateError ? <Text style={styles.fieldError}>{wsCreateError}</Text> : null}
            </View>
          </Card>

          {/* Export & Document Preferences */}
          <SectionLabel>Export Preferences</SectionLabel>
          <Card>
            <View style={styles.prefRow}>
              <View style={styles.prefText}>
                <Text style={styles.prefLabel}>Default export format</Text>
                <Text style={styles.prefHint}>
                  Selected by default when exporting documents or downloading drafts.
                </Text>
              </View>
            </View>
            <SegmentedControl<ExportOption>
              options={[
                { value: "pdf", label: "PDF" },
                { value: "docx", label: "DOCX" },
                { value: "markdown", label: "Markdown" },
                { value: "html", label: "HTML" },
                { value: "json", label: "JSON" },
              ]}
              value={exportFormat}
              onChange={handleExportFormatChange}
            />
            <Pressable
              style={({ pressed }) => [
                styles.toggleRow,
                pressed && styles.togglePressed,
              ]}
              onPress={handleCompactToggle}
            >
              <View style={styles.prefText}>
                <Text style={styles.prefLabel}>Compact lists</Text>
                <Text style={styles.prefHint}>
                  Use tighter spacing in document and draft lists.
                </Text>
              </View>
              <View style={[styles.switch, compactLists && styles.switchOn]}>
                <View style={[styles.knob, compactLists && styles.knobOn]} />
              </View>
            </Pressable>
          </Card>

          {/* Appearance & Interface Theme */}
          <SectionLabel>Appearance & Interface Theme</SectionLabel>
          <Card>
            <View style={styles.prefRow}>
              <View style={styles.prefText}>
                <Text style={styles.prefLabel}>Visual Theme</Text>
                <Text style={styles.prefHint}>
                  Choose between high-contrast dark technical editorial or crisp white document drafting.
                </Text>
              </View>
            </View>
            <SegmentedControl<ThemeMode>
              options={[
                { value: "dark", label: "Dark Mode", icon: "Moon" },
                { value: "light", label: "Light Mode", icon: "Sun" },
              ]}
              value={currentThemeMode}
              onChange={handleThemeChange}
            />
          </Card>

          {/* AI Providers & Engine Configuration */}
          <SectionLabel>AI Providers & Engine Configuration</SectionLabel>
          <Card>
            <View style={styles.prefRow}>
              <View style={styles.prefText}>
                <Text style={styles.prefLabel}>Supported AI Providers</Text>
                <Text style={styles.prefHint}>
                  Draftoryn supports OpenAI, Anthropic Claude, Groq, and Google Gemini. Select your preferred engine or enter your own API key for dedicated model access.
                </Text>
              </View>
            </View>

            {/* Security Isolation Notice */}
            <View style={{ backgroundColor: theme.surface2, borderWidth: 1, borderColor: theme.border, borderRadius: 8, padding: 14, marginBottom: 16, flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(47, 107, 255, 0.12)", alignItems: "center", justifyContent: "center" }}>
                <Icon name="Shield" size={18} color={theme.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: theme.font.sansSemi, fontSize: 13, color: theme.text, marginBottom: 3 }}>
                  Client-Side Key Storage & Zero-Knowledge Isolation
                </Text>
                <Text style={{ fontFamily: theme.font.sans, fontSize: 12, color: theme.muted, lineHeight: 18 }}>
                  For maximum security, your API keys are stored exclusively inside your browser's local storage on this device. Keys are strictly client-side and are NEVER transmitted to, saved in, or synced with any remote database.
                </Text>
              </View>
            </View>

            {/* Provider Tabs */}
            <View style={styles.aiProviderTabs}>
              {(["openai", "anthropic", "groq", "gemini"] as AiProviderType[]).map((p) => {
                const info = AI_PROVIDERS[p];
                const isSelected = activeAiTab === p;
                const isDefault = aiSettings.defaultProvider === p;
                return (
                  <Pressable
                    key={p}
                    style={[styles.aiProviderTab, isSelected && styles.aiProviderTabSelected]}
                    onPress={() => {
                      setActiveAiTab(p);
                      setTestResult(null);
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={[styles.aiProviderTabText, isSelected && styles.aiProviderTabTextSelected]}>
                        {info.name}
                      </Text>
                      {isDefault && (
                        <View style={styles.aiDefaultBadge}>
                          <Text style={styles.aiDefaultBadgeText}>DEFAULT</Text>
                        </View>
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {/* Active Provider Details Card */}
            <View style={styles.aiActivePanel}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <View style={{ flex: 1, minWidth: 180 }}>
                  <Text style={styles.aiProviderHeading}>{AI_PROVIDERS[activeAiTab].name}</Text>
                  <Text style={styles.aiProviderDesc}>{AI_PROVIDERS[activeAiTab].description}</Text>
                </View>
                {aiSettings.defaultProvider !== activeAiTab ? (
                  <Button
                    label="Set as Default Provider"
                    variant="secondary"
                    onPress={() => {
                      updateAiSetting({ defaultProvider: activeAiTab });
                      showSavedFeedback();
                    }}
                  />
                ) : (
                  <View style={styles.aiActiveDefaultPill}>
                    <Icon name="CheckCircle" size={13} color={theme.ok} />
                    <Text style={styles.aiActiveDefaultPillText}>Active Default Provider</Text>
                  </View>
                )}
              </View>

              {/* Model Input & Presets */}
              <View style={{ gap: 6, marginTop: 14 }}>
                <Text style={styles.inputLabel}>Model Identifier</Text>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <TextInput
                    style={[styles.textInput, { flex: 1 }]}
                    value={
                      activeAiTab === "openai"
                        ? (aiSettings.openaiModel !== undefined ? aiSettings.openaiModel : AI_PROVIDERS.openai.defaultModel)
                        : activeAiTab === "anthropic"
                        ? (aiSettings.anthropicModel !== undefined ? aiSettings.anthropicModel : AI_PROVIDERS.anthropic.defaultModel)
                        : activeAiTab === "groq"
                        ? (aiSettings.groqModel !== undefined ? aiSettings.groqModel : AI_PROVIDERS.groq.defaultModel)
                        : (aiSettings.geminiModel !== undefined ? aiSettings.geminiModel : AI_PROVIDERS.gemini.defaultModel)
                    }
                    onChangeText={(val) => {
                      if (activeAiTab === "openai") setAiSettings((p) => ({ ...p, openaiModel: val }));
                      else if (activeAiTab === "anthropic") setAiSettings((p) => ({ ...p, anthropicModel: val }));
                      else if (activeAiTab === "groq") setAiSettings((p) => ({ ...p, groqModel: val }));
                      else if (activeAiTab === "gemini") setAiSettings((p) => ({ ...p, geminiModel: val }));
                    }}
                    placeholder={AI_PROVIDERS[activeAiTab].defaultModel}
                    placeholderTextColor={theme.muted}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <Button
                    label="Save Model"
                    variant="primary"
                    onPress={() => handleSaveModel()}
                    style={{ minWidth: 100 }}
                  />
                </View>
                <Text style={{ fontFamily: theme.font.sans, fontSize: 11.5, color: theme.muted }}>
                  Enter any model name supported by your {AI_PROVIDERS[activeAiTab].name} account, or choose a preset below:
                </Text>

                {/* Preset Chips */}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                  {AI_PROVIDERS[activeAiTab].models.map((m) => {
                    const currentModel =
                      activeAiTab === "openai"
                        ? (aiSettings.openaiModel || AI_PROVIDERS.openai.defaultModel)
                        : activeAiTab === "anthropic"
                        ? (aiSettings.anthropicModel || AI_PROVIDERS.anthropic.defaultModel)
                        : activeAiTab === "groq"
                        ? (aiSettings.groqModel || AI_PROVIDERS.groq.defaultModel)
                        : (aiSettings.geminiModel || AI_PROVIDERS.gemini.defaultModel);
                    const isModelChosen = currentModel === m;
                    return (
                      <Pressable
                        key={m}
                        style={[styles.aiModelChip, isModelChosen && styles.aiModelChipSelected]}
                        onPress={() => handleSaveModel(m)}
                      >
                        <Text style={[styles.aiModelChipText, isModelChosen && styles.aiModelChipTextSelected]}>
                          {m}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Custom API Key Input */}
              <View style={{ gap: 6, marginTop: 14 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={styles.inputLabel}>Custom API Key (Optional)</Text>
                  <Pressable onPress={() => setShowApiKey((v) => !v)} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Icon name={showApiKey ? "EyeOff" : "Eye"} size={13} color={theme.muted} />
                    <Text style={{ fontFamily: theme.font.mono, fontSize: 11, color: theme.muted }}>
                      {showApiKey ? "Hide" : "Show"}
                    </Text>
                  </Pressable>
                </View>
                <TextInput
                  style={styles.textInput}
                  value={
                    activeAiTab === "openai"
                      ? aiSettings.openaiApiKey || ""
                      : activeAiTab === "anthropic"
                      ? aiSettings.anthropicApiKey || ""
                      : activeAiTab === "groq"
                      ? aiSettings.groqApiKey || ""
                      : aiSettings.geminiApiKey || ""
                  }
                  onChangeText={(val) => {
                    if (activeAiTab === "openai") updateAiSetting({ openaiApiKey: val });
                    else if (activeAiTab === "anthropic") updateAiSetting({ anthropicApiKey: val });
                    else if (activeAiTab === "groq") updateAiSetting({ groqApiKey: val });
                    else if (activeAiTab === "gemini") updateAiSetting({ geminiApiKey: val });
                  }}
                  placeholder={AI_PROVIDERS[activeAiTab].keyPlaceholder}
                  placeholderTextColor={theme.muted}
                  secureTextEntry={!showApiKey}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Text style={{ fontFamily: theme.font.sans, fontSize: 11.5, color: theme.muted, lineHeight: 16 }}>
                  Leave blank to use Draftoryn server configuration, or provide your personal key for direct quota.
                </Text>
              </View>

              {/* Test Connection Row */}
              <View style={{ marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderColor: theme.border, flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                <View style={{ flex: 1, minWidth: 200 }}>
                  <Text style={{ fontFamily: theme.font.sansSemi, fontSize: 13, color: theme.text }}>Verify Connection</Text>
                  <Text style={{ fontFamily: theme.font.sans, fontSize: 12, color: theme.muted }}>
                    Send a test ping to {AI_PROVIDERS[activeAiTab].name} to verify your API key and latency.
                  </Text>
                </View>
                <Button
                  label={testingAi ? "Testing…" : `Test ${AI_PROVIDERS[activeAiTab].name}`}
                  variant="secondary"
                  disabled={testingAi}
                  onPress={handleTestAi}
                />
              </View>

              {/* Test Result Banner */}
              {testResult && (
                <View style={[styles.aiTestResultBox, testResult.success ? styles.aiTestSuccess : styles.aiTestError]}>
                  <Icon name={testResult.success ? "CheckCircle" : "AlertCircle"} size={16} color={testResult.success ? theme.ok : "#D94A4A"} />
                  <Text style={[styles.aiTestResultText, { color: testResult.success ? theme.ok : "#D94A4A" }]}>
                    {testResult.success ? testResult.message : testResult.error}
                  </Text>
                </View>
              )}
            </View>
          </Card>

          {/* Security & Session Inactivity Timeout */}
          <SectionLabel>Security & Session Inactivity Timeout</SectionLabel>
          <Card>
            <View style={styles.prefRow}>
              <View style={styles.prefText}>
                <Text style={styles.prefLabel}>Idle Session Timeout</Text>
                <Text style={styles.prefHint}>
                  To protect confidential penetration testing agreements and security findings, sessions automatically lock after inactivity.
                </Text>
              </View>
            </View>
            <SegmentedControl<string>
              options={[
                { value: "15", label: "15 min (Standard)" },
                { value: "30", label: "30 min" },
                { value: "60", label: "60 min" },
              ]}
              value={String(sessionTimeoutMinutes)}
              onChange={handleTimeoutChange}
            />
            <View style={{ marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderColor: theme.border, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={{ fontFamily: theme.font.sansSemi, fontSize: 13, color: theme.text }}>Preview Warning Popup</Text>
                <Text style={{ fontFamily: theme.font.sans, fontSize: 12, color: theme.muted }}>Test the "Extend Session" warning dialog and countdown.</Text>
              </View>
              <Button
                label="Test Warning"
                variant="secondary"
                onPress={triggerTestWarning}
              />
            </View>
          </Card>

          {/* Cybersecurity Tester / Provider Profile */}
          <SectionLabel>Cybersecurity Tester / Provider Profile</SectionLabel>
          <Card>
            <Text style={styles.profileIntro}>
              Configure your testing organization and assessor contact details to automatically autofill agreements, statements of work, and assessment reports in one touch.
            </Text>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Testing Firm / Organization Name</Text>
              <TextInput
                style={styles.textInput}
                value={testerProfile.providerName}
                onChangeText={(v) => setTesterProfile((p) => ({ ...p, providerName: v }))}
                placeholder="e.g., Draftoryn Security Consulting Inc."
                placeholderTextColor={theme.muted}
              />
            </View>

            <View style={styles.inputRow}>
              <View style={styles.inputCol}>
                <Text style={styles.inputLabel}>Lead Assessor / Tester Name</Text>
                <TextInput
                  style={styles.textInput}
                  value={testerProfile.providerContactName}
                  onChangeText={(v) => setTesterProfile((p) => ({ ...p, providerContactName: v }))}
                  placeholder="e.g., Alex Mercer"
                  placeholderTextColor={theme.muted}
                />
              </View>
              <View style={styles.inputCol}>
                <View style={styles.labelWithValidation}>
                  <Text style={styles.inputLabel}>Tester Email Address</Text>
                  {testerProfile.providerContactEmail && !validateEmail(testerProfile.providerContactEmail) ? (
                    <Text style={styles.fieldError}>Invalid email</Text>
                  ) : null}
                </View>
                <TextInput
                  style={[
                    styles.textInput,
                    testerProfile.providerContactEmail && !validateEmail(testerProfile.providerContactEmail)
                      ? styles.inputErrorBorder
                      : null,
                  ]}
                  value={testerProfile.providerContactEmail}
                  onChangeText={(v) => setTesterProfile((p) => ({ ...p, providerContactEmail: v }))}
                  placeholder="alex@draftoryn.io"
                  placeholderTextColor={theme.muted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>
            </View>

            <View style={styles.inputRow}>
              <View style={styles.inputCol}>
                <Text style={styles.inputLabel}>Department / Practice Unit</Text>
                <TextInput
                  style={styles.textInput}
                  value={testerProfile.providerDepartment}
                  onChangeText={(v) => setTesterProfile((p) => ({ ...p, providerDepartment: v }))}
                  placeholder="e.g., Red Team & Offensive Operations"
                  placeholderTextColor={theme.muted}
                />
              </View>
              <View style={styles.inputCol}>
                <View style={styles.labelWithValidation}>
                  <Text style={styles.inputLabel}>Direct / Emergency Phone</Text>
                  {testerProfile.providerPhone && !validatePhone(testerProfile.providerPhone) ? (
                    <Text style={styles.fieldError}>Invalid phone</Text>
                  ) : null}
                </View>
                <TextInput
                  style={[
                    styles.textInput,
                    testerProfile.providerPhone && !validatePhone(testerProfile.providerPhone)
                      ? styles.inputErrorBorder
                      : null,
                  ]}
                  value={testerProfile.providerPhone ?? ""}
                  onChangeText={(v) => setTesterProfile((p) => ({ ...p, providerPhone: v }))}
                  placeholder="+1 (555) 019-2834"
                  placeholderTextColor={theme.muted}
                  keyboardType="phone-pad"
                />
              </View>
            </View>
          </Card>

          {/* Client / Organization Profile */}
          <SectionLabel>Client / Target Organization Profile</SectionLabel>
          <Card>
            <Text style={styles.profileIntro}>
              Store your default client organization or sponsor information for quick one-click autofilling.
            </Text>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Client Legal Entity Name</Text>
              <TextInput
                style={styles.textInput}
                value={clientProfile.clientName}
                onChangeText={(v) => setClientProfile((p) => ({ ...p, clientName: v }))}
                placeholder="e.g., Acme Technologies Corp."
                placeholderTextColor={theme.muted}
              />
            </View>

            <View style={styles.inputRow}>
              <View style={styles.inputCol}>
                <Text style={styles.inputLabel}>Client Primary Contact Name</Text>
                <TextInput
                  style={styles.textInput}
                  value={clientProfile.clientContactName}
                  onChangeText={(v) => setClientProfile((p) => ({ ...p, clientContactName: v }))}
                  placeholder="e.g., Jane Doe"
                  placeholderTextColor={theme.muted}
                />
              </View>
              <View style={styles.inputCol}>
                <View style={styles.labelWithValidation}>
                  <Text style={styles.inputLabel}>Client Contact Email</Text>
                  {clientProfile.clientContactEmail && !validateEmail(clientProfile.clientContactEmail) ? (
                    <Text style={styles.fieldError}>Invalid email</Text>
                  ) : null}
                </View>
                <TextInput
                  style={[
                    styles.textInput,
                    clientProfile.clientContactEmail && !validateEmail(clientProfile.clientContactEmail)
                      ? styles.inputErrorBorder
                      : null,
                  ]}
                  value={clientProfile.clientContactEmail}
                  onChangeText={(v) => setClientProfile((p) => ({ ...p, clientContactEmail: v }))}
                  placeholder="jane.doe@acme.com"
                  placeholderTextColor={theme.muted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>
            </View>

            <View style={styles.inputRow}>
              <View style={styles.inputCol}>
                <Text style={styles.inputLabel}>Department / Business Unit</Text>
                <TextInput
                  style={styles.textInput}
                  value={clientProfile.clientDepartment}
                  onChangeText={(v) => setClientProfile((p) => ({ ...p, clientDepartment: v }))}
                  placeholder="e.g., Information Security / Infrastructure"
                  placeholderTextColor={theme.muted}
                />
              </View>
              <View style={styles.inputCol}>
                <Text style={styles.inputLabel}>Authorizing Sponsor / Signatory</Text>
                <TextInput
                  style={styles.textInput}
                  value={clientProfile.authorizedBy}
                  onChangeText={(v) => setClientProfile((p) => ({ ...p, authorizedBy: v }))}
                  placeholder="e.g., Chief Information Security Officer"
                  placeholderTextColor={theme.muted}
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <View style={styles.labelWithValidation}>
                <Text style={styles.inputLabel}>Client Contact Phone</Text>
                {clientProfile.clientPhone && !validatePhone(clientProfile.clientPhone) ? (
                  <Text style={styles.fieldError}>Invalid phone</Text>
                ) : null}
              </View>
              <TextInput
                style={[
                  styles.textInput,
                  clientProfile.clientPhone && !validatePhone(clientProfile.clientPhone)
                    ? styles.inputErrorBorder
                    : null,
                ]}
                value={clientProfile.clientPhone ?? ""}
                onChangeText={(v) => setClientProfile((p) => ({ ...p, clientPhone: v }))}
                placeholder="+1 (555) 839-1029"
                placeholderTextColor={theme.muted}
                keyboardType="phone-pad"
              />
            </View>
          </Card>

          {/* Save Button Bar */}
          <View style={styles.saveButtonBar}>
            <Button
              label={
                saveStatus === "saving"
                  ? "Saving profiles & preferences…"
                  : saveStatus === "saved"
                  ? "✓ Profiles & Preferences Saved"
                  : "Save Profiles & Preferences"
              }
              variant={saveStatus === "saved" ? "secondary" : "primary"}
              onPress={handleSaveProfiles}
              disabled={saveStatus === "saving"}
              style={(saveStatus === "saved" ? [styles.saveButtonFull, styles.saveButtonSaved] : styles.saveButtonFull) as any}
            />
            {saveStatus === "saved" && (
              <View style={styles.saveInlineConfirmation}>
                <Icon name="Check" size={14} color={theme.ok} />
                <Text style={styles.saveInlineConfirmationText}>Settings and profiles saved successfully.</Text>
              </View>
            )}
          </View>

          {/* About */}
          <SectionLabel>About</SectionLabel>
          <Card>
            <View style={styles.aboutRow}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Image
                  source={require("../../assets/icon.png")}
                  style={{ width: 24, height: 24, borderRadius: 5 }}
                  resizeMode="contain"
                />
                <Text style={styles.aboutName}>Draftoryn</Text>
              </View>
            </View>
            <Text style={styles.bodyText}>
              Professional technical editorial software for cybersecurity authorizations, assessment reports, threat models, and architectural specifications.
            </Text>
          </Card>

          {/* Authentication */}
          <SectionLabel>Authentication</SectionLabel>
          <Card>
            <Text style={styles.bodyText}>
              You are signed in to Draftoryn. Signing out ends your session on this device.
            </Text>
            <Button
              label="Sign out"
              variant="danger"
              onPress={handleSignOut}
              style={styles.actionButton}
            />
          </Card>
        </>
      )}

      <Dialog
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        title="Account Management"
      >
        <Text style={styles.bodyText}>
          Your Draftoryn account is handled securely, including your
          sign-in, email, and password. Multi-factor authentication and credentials
          are encrypted with security standards.
        </Text>
        <Button
          label="Close"
          variant="secondary"
          onPress={() => setManageOpen(false)}
          style={styles.actionButton}
        />
      </Dialog>

      {/* Delete Workspace Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteWsTarget)}
        onClose={() => setDeleteWsTarget(null)}
        title="Delete Workspace"
      >
        <View style={{ gap: 16 }}>
          <Text style={{ fontFamily: theme.font.sans, fontSize: 14, color: theme.text, lineHeight: 22 }}>
            Are you sure you want to delete workspace{" "}
            <Text style={{ fontFamily: theme.font.sansBold, color: theme.text }}>
              "{deleteWsTarget?.name}"
            </Text>
            {deleteTargetDocCount !== null
              ? ` and its ${deleteTargetDocCount} document${deleteTargetDocCount === 1 ? "" : "s"}?`
              : ` and all documents associated with it?`}{" "}
            This action cannot be undone.
          </Text>
          {wsDeleteError ? <Text style={styles.fieldError}>{wsDeleteError}</Text> : null}
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 8 }}>
            <Button
              label="Cancel"
              variant="secondary"
              onPress={() => setDeleteWsTarget(null)}
            />
            <Button
              label={isDeletingWs ? "Deleting…" : "Delete Workspace"}
              variant="danger"
              onPress={handleConfirmDeleteWorkspace}
              disabled={isDeletingWs}
            />
          </View>
        </View>
      </Dialog>

      {/* Saved Model Identifier Confirmation Dialog */}
      <Dialog
        open={savedModelModal.open}
        onClose={() => setSavedModelModal((prev) => ({ ...prev, open: false }))}
        title="Model Identifier Saved"
      >
        <View style={{ gap: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: theme.okBg,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 1,
                borderColor: theme.ok,
              }}
            >
              <Icon name="Check" size={20} color={theme.ok} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: theme.font.sansBold, fontSize: 15, color: theme.text }}>
                {savedModelModal.providerName} Model Updated
              </Text>
              <Text style={{ fontFamily: theme.font.sans, fontSize: 13, color: theme.muted, marginTop: 2 }}>
                Model configuration successfully saved to your profile and device.
              </Text>
            </View>
          </View>

          <View
            style={{
              padding: 12,
              backgroundColor: theme.surface2,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.border,
            }}
          >
            <Text style={{ fontFamily: theme.font.mono, fontSize: 11, color: theme.muted, textTransform: "uppercase", letterSpacing: 0.5 }}>
              Active Model Identifier
            </Text>
            <Text style={{ fontFamily: theme.font.mono, fontWeight: "600", fontSize: 14, color: theme.text, marginTop: 4 }}>
              {savedModelModal.model}
            </Text>
          </View>

          <View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 4 }}>
            <Button
              label="Got it"
              variant="primary"
              onPress={() => setSavedModelModal((prev) => ({ ...prev, open: false }))}
            />
          </View>
        </View>
      </Dialog>
    </ScrollView>

    {/* Floating unmissable toast confirmation */}
    {saveStatus === "saved" && (
      <View style={styles.floatingSavedToast}>
        <View style={styles.floatingSavedDot} />
        <Icon name="Check" size={16} color={theme.ok} />
        <Text style={styles.floatingSavedText}>Settings and profiles saved successfully.</Text>
      </View>
    )}
  </View>
);
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.bg,
  },
  body: {
    padding: 20,
    paddingTop: 32,
    paddingBottom: 64,
    width: "100%",
    maxWidth: 780,
    alignSelf: "center",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  title: {
    marginBottom: 0,
  },
  saveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    backgroundColor: theme.surface2,
    borderRadius: theme.radiusSm,
    borderWidth: 1,
    borderColor: theme.border,
  },
  saveBadgeSuccess: {
    backgroundColor: theme.okBg,
    borderColor: "rgba(16, 185, 129, 0.35)",
  },
  saveBadgeText: {
    fontFamily: theme.font.sansMedium,
    fontSize: 12,
    color: theme.accent,
  },
  loadingBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
  },
  muted: {
    fontFamily: theme.font.sans,
    color: theme.muted,
    fontSize: 15,
  },
  bodyText: {
    fontFamily: theme.font.sans,
    color: theme.text,
    fontSize: 15,
    lineHeight: 22,
  },
  profileIntro: {
    fontFamily: theme.font.sans,
    color: theme.muted,
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 16,
  },
  accountRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  accountMeta: {
    flex: 1,
  },
  accountName: {
    fontFamily: theme.font.serifSemi,
    color: theme.text,
    fontSize: 20,
    marginBottom: 2,
  },
  accountEmail: {
    fontFamily: theme.font.mono,
    color: theme.muted,
    fontSize: 13,
  },
  workspaceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  workspaceIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: "center",
    justifyContent: "center",
  },
  workspaceMeta: {
    flex: 1,
  },
  workspaceName: {
    fontFamily: theme.font.serifSemi,
    fontSize: 17,
    color: theme.text,
    marginBottom: 4,
  },
  neonSyncRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  neonDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: theme.ok,
  },
  neonSyncText: {
    fontFamily: theme.font.mono,
    fontSize: 11,
    color: theme.muted,
  },
  actionButton: {
    marginTop: 16,
  },
  prefRow: {
    marginBottom: 14,
  },
  prefText: {
    flex: 1,
  },
  prefLabel: {
    fontFamily: theme.font.sansMedium,
    color: theme.text,
    fontSize: 15,
    marginBottom: 2,
  },
  prefHint: {
    fontFamily: theme.font.sans,
    color: theme.muted,
    fontSize: 13,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    marginTop: 16,
    borderTopWidth: 1,
    borderColor: theme.border,
  },
  togglePressed: {
    opacity: 0.7,
  },
  switch: {
    width: 44,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 2,
    justifyContent: "center",
  },
  switchOn: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
  },
  knob: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: theme.surface,
    ...theme.shadowSm,
  },
  knobOn: {
    alignSelf: "flex-end",
    backgroundColor: theme.accentForeground,
  },
  inputGroup: {
    marginBottom: 14,
  },
  inputRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 14,
  },
  inputCol: {
    flex: 1,
  },
  labelWithValidation: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  inputLabel: {
    fontFamily: theme.font.sansMedium,
    fontSize: 13,
    color: theme.text,
    marginBottom: 6,
  },
  fieldError: {
    fontFamily: theme.font.sans,
    fontSize: 11.5,
    color: theme.danger,
    marginBottom: 4,
  },
  textInput: {
    fontFamily: theme.font.sans,
    fontSize: 14,
    color: theme.text,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: theme.radiusSm,
    paddingVertical: 9,
    paddingHorizontal: 12,
    outlineStyle: "none",
  } as any,
  inputErrorBorder: {
    borderColor: theme.danger,
  },
  saveButtonBar: {
    marginTop: 20,
    marginBottom: 8,
  },
  saveButtonFull: {
    width: "100%",
  },
  aboutRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  aboutName: {
    fontFamily: theme.font.serifSemi,
    fontSize: 16,
    color: theme.text,
  },
  aboutVersion: {
    fontFamily: theme.font.monoMedium,
    fontSize: 12,
    color: theme.muted,
  },
  wsItemCard: {
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: theme.radiusSm,
    padding: 12,
  },
  wsItemCardActive: {
    borderColor: theme.accent,
    backgroundColor: theme.surfaceHover,
  },
  wsItemContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  },
  wsItemTitle: {
    fontFamily: theme.font.sansSemi,
    fontSize: 14,
    color: theme.text,
  },
  wsActivePill: {
    paddingVertical: 2,
    paddingHorizontal: 6,
    backgroundColor: "rgba(47, 107, 255, 0.12)",
    borderRadius: 2,
  },
  wsActivePillText: {
    fontFamily: theme.font.monoMedium,
    fontSize: 9,
    color: theme.accent,
    letterSpacing: 0.8,
  },
  wsItemSlug: {
    fontFamily: theme.font.mono,
    fontSize: 11,
    color: theme.muted,
    marginTop: 3,
  },
  wsItemActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  wsActionBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  createWsBox: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderColor: theme.border,
  },
  createWsTitle: {
    fontFamily: theme.font.monoMedium,
    fontSize: 10,
    letterSpacing: 1,
    color: theme.muted,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  createWsRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
  },
  floatingSavedToast: {
    position: "absolute",
    bottom: 24,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.surface,
    borderColor: theme.ok,
    borderWidth: 1.5,
    borderRadius: theme.radiusSm,
    paddingVertical: 12,
    paddingHorizontal: 20,
    ...theme.shadowMd,
    zIndex: 9999,
  },
  floatingSavedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.ok,
  },
  floatingSavedText: {
    fontFamily: theme.font.sansMedium,
    fontSize: 14,
    color: theme.text,
  },
  saveButtonSaved: {
    borderColor: theme.ok,
  },
  saveInlineConfirmation: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
    alignSelf: "center",
  },
  saveInlineConfirmationText: {
    fontFamily: theme.font.sansMedium,
    fontSize: 13,
    color: theme.ok,
  },

  // AI Configuration Styles
  aiProviderTabs: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginVertical: 14,
  },
  aiProviderTab: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: theme.radiusSm,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.border,
  },
  aiProviderTabSelected: {
    backgroundColor: theme.surfaceHover,
    borderColor: theme.borderActive,
  },
  aiProviderTabText: {
    fontFamily: theme.font.sansMedium,
    fontSize: 13,
    color: theme.muted,
  },
  aiProviderTabTextSelected: {
    color: theme.text,
    fontFamily: theme.font.sansBold,
  },
  aiDefaultBadge: {
    backgroundColor: theme.accent,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 3,
  },
  aiDefaultBadgeText: {
    fontFamily: theme.font.monoMedium,
    fontSize: 9,
    color: "#FFFFFF",
    letterSpacing: 0.8,
  },
  aiActivePanel: {
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    padding: 16,
  },
  aiProviderHeading: {
    fontFamily: theme.font.sansBold,
    fontSize: 15,
    color: theme.text,
    marginBottom: 2,
  },
  aiProviderDesc: {
    fontFamily: theme.font.sans,
    fontSize: 12.5,
    color: theme.muted,
    lineHeight: 18,
  },
  aiActiveDefaultPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radiusSm,
    backgroundColor: "rgba(49, 183, 122, 0.12)",
    borderWidth: 1,
    borderColor: theme.ok,
  },
  aiActiveDefaultPillText: {
    fontFamily: theme.font.sansMedium,
    fontSize: 12,
    color: theme.ok,
  },
  aiModelChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radiusSm,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  aiModelChipSelected: {
    borderColor: theme.borderActive,
    backgroundColor: theme.surfaceHover,
  },
  aiModelChipText: {
    fontFamily: theme.font.mono,
    fontSize: 12,
    color: theme.muted,
  },
  aiModelChipTextSelected: {
    color: theme.text,
    fontFamily: theme.font.monoMedium,
  },
  aiTestResultBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: theme.radiusSm,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  aiTestSuccess: {
    backgroundColor: "rgba(49, 183, 122, 0.08)",
    borderColor: theme.ok,
  },
  aiTestError: {
    backgroundColor: "rgba(217, 74, 74, 0.08)",
    borderColor: "#D94A4A",
  },
  aiTestResultText: {
    fontFamily: theme.font.sansMedium,
    fontSize: 12.5,
    flex: 1,
  },
});
