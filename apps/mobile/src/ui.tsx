import type { ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
  type TextInputProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Defs, Path, Pattern, Rect } from "react-native-svg";
import { blocks } from "./answer.ts";
import { direction } from "./words.ts";

// The same colors as the desktop app.
const palettes = {
  dark: {
    ground: "#15161d",
    card: "#20212b",
    pick: "#353052",
    line: "#31333f",
    edge: "#6d7086",
    text: "#f8f8fb",
    muted: "#a6a8b8",
    solid: "#6f5fc0",
    link: "#8ccbf2",
    running: "#77bee8",
    done: "#63c79b",
    failed: "#f2938a",
  },
  light: {
    ground: "#f8f8fb",
    card: "#ffffff",
    pick: "#e9e5fa",
    line: "#dfe1ea",
    edge: "#80839a",
    text: "#20212b",
    muted: "#5f6173",
    solid: "#6f5fc0",
    link: "#226f9f",
    running: "#226f9f",
    done: "#1f7a51",
    failed: "#b4322a",
  },
};
export const useColors = () =>
  palettes[useColorScheme() === "light" ? "light" : "dark"];

const sides = {
  rtl: { writingDirection: "rtl", textAlign: "right" },
  ltr: { writingDirection: "ltr", textAlign: "left" },
} as const;
/** Arabic and Hebrew start on the right, whatever the language of the phone. */
const side = (text: string) => sides[direction(text)];

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <Svg
      width={(size * 296.6) / 446.1}
      height={size}
      viewBox="0 0 296.6 446.1"
      accessibilityElementsHidden
    >
      <Path
        fill="#77bee8"
        d="M0 0L65.8 0L65.8 76.67C65.8 111.98 71.43 144.96 88.02 169.95C102.86 192.31 120.91 204.98 138.77 204.98L148.3 204.98C180.35 204.98 204.98 229.62 204.98 261.67C204.98 293.71 180.35 318.35 148.3 318.35C116.25 318.35 91.62 293.71 91.62 261.67C91.62 255.26 93.69 248 93.69 241.2C93.69 209.39 62.81 182.88 33.16 182.88C27.31 182.88 17.62 181.92 0 191.3L0 0Z"
      />
      <Path
        fill="#7f6ccb"
        d="M0 446.1L0 261.55C0 251.68 2.4 229.91 6.43 219.19C12.78 202.27 29.21 200.6 33.77 200.6C53.05 200.6 71.41 213.59 71.41 229.51C71.41 234.81 65.8 247.34 65.8 264.94L65.8 446.1L0 446.1ZM230.9 446.1L230.9 264.54C230.9 201.76 181.6 179.36 149.94 179.36C135.21 179.36 134.89 180.81 124.89 182.25C108.48 176.79 98.48 158.81 98.48 144.97C98.48 130.69 108.71 122.27 120.68 119.58C130.61 117.35 139.28 116.02 152.93 116.02C228.85 116.02 296.55 173.85 296.55 262.46L296.55 446.1L230.9 446.1Z"
      />
    </Svg>
  );
}
function Dots({ color }: { color: string }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern
            id="dots"
            width="26"
            height="26"
            patternUnits="userSpaceOnUse"
          >
            <Circle cx="13" cy="13" r="1" fill={color} opacity="0.3" />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#dots)" />
      </Svg>
    </View>
  );
}

export function Screen({
  title,
  back,
  action,
  footer,
  refresh,
  children,
}: {
  title?: string;
  back?: () => void;
  action?: ReactNode;
  footer?: ReactNode;
  refresh?: { busy: boolean; run: () => void };
  children: ReactNode;
}) {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <Dots color={c.muted} />
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          {(back || action) && (
            <View style={s.bar}>
              {back ? <Link title="Back" onPress={back} /> : <View />}
              {action}
            </View>
          )}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={s.page}
            refreshControl={
              refresh && (
                <RefreshControl
                  refreshing={refresh.busy}
                  onRefresh={refresh.run}
                  tintColor={c.muted}
                />
              )
            }
          >
            {title && (
              <Text
                accessibilityRole="header"
                style={[s.title, { color: c.text }]}
              >
                {title}
              </Text>
            )}
            {children}
          </ScrollView>
          {footer && <View style={s.footer}>{footer}</View>}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
export function Card({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View style={[s.card, { backgroundColor: c.card, borderColor: c.line }]}>
      {children}
    </View>
  );
}
export function Words({
  children,
  muted,
  big,
}: {
  children: string;
  muted?: boolean;
  big?: boolean;
}) {
  const c = useColors();
  return (
    <Text
      style={[
        big ? s.big : s.text,
        { color: muted ? c.muted : c.text },
        side(children),
      ]}
    >
      {children}
    </Text>
  );
}
/** An agent's answer, with its code, lists and bold words. */
export function Answer({ children }: { children: string }) {
  const c = useColors();
  return (
    <View>
      {blocks(children).map((b, i) =>
        b.kind === "code" ? (
          <View
            key={i}
            style={[s.code, { borderColor: c.line, backgroundColor: c.ground }]}
          >
            <Text selectable style={[s.mono, { color: c.text }, sides.ltr]}>
              {b.text}
            </Text>
          </View>
        ) : (
          <Text
            key={i}
            selectable
            style={[
              s.text,
              { color: c.text },
              b.heading && s.strong,
              sides[b.dir],
            ]}
          >
            {b.parts.map((p, n) => (
              <Text
                key={n}
                style={p.look === "code" ? s.mono : p.look && s.strong}
              >
                {p.text}
              </Text>
            ))}
          </Text>
        ),
      )}
    </View>
  );
}
export function Heading({ children }: { children: string }) {
  const c = useColors();
  return (
    <Text accessibilityRole="header" style={[s.heading, { color: c.text }]}>
      {children}
    </Text>
  );
}
export function Problem({ children }: { children: string }) {
  const c = useColors();
  if (!children) return null;
  return (
    <Text
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[s.text, { color: c.failed }]}
    >
      {children}
    </Text>
  );
}
export function Button({
  title,
  onPress,
  disabled,
  busy,
  quiet,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  quiet?: boolean;
}) {
  const c = useColors();
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        quiet
          ? { backgroundColor: c.card, borderColor: c.line }
          : { backgroundColor: c.solid, borderColor: c.solid },
        { opacity: off ? 0.5 : pressed ? 0.8 : 1 },
      ]}
    >
      {busy && <ActivityIndicator color={quiet ? c.text : "#ffffff"} />}
      <Text style={[s.strong, { color: quiet ? c.text : "#ffffff" }]}>
        {title}
      </Text>
    </Pressable>
  );
}
export function Link({
  title,
  onPress,
}: {
  title: string;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [s.link, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={[s.strong, { color: c.link }]}>{title}</Text>
    </Pressable>
  );
}
export function Field({
  label,
  ...input
}: { label: string } & Omit<TextInputProps, "style">) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      <Text style={[s.strong, { color: c.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        {...input}
        style={[
          s.field,
          {
            color: c.text,
            borderColor: c.edge,
            backgroundColor: c.ground,
            minHeight: input.multiline ? 120 : 48,
          },
          side(input.value ?? ""),
        ]}
      />
    </View>
  );
}
/** One choice out of a few, as rows that wrap. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; name: string }[];
  onChange: (id: T) => void;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      <Text style={[s.strong, { color: c.text }]}>{label}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={s.choices}
      >
        {options.map((x) => {
          const on = x.id === value;
          return (
            <Pressable
              key={x.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => onChange(x.id)}
              style={[
                s.choice,
                {
                  borderColor: on ? c.solid : c.line,
                  backgroundColor: on ? c.pick : c.ground,
                },
              ]}
            >
              <Text style={[s.strong, { color: c.text }]}>{x.name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
export function Row({
  title,
  detail,
  status,
  onPress,
}: {
  title: string;
  detail: string;
  status: string;
  onPress?: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${title}, ${statusName(status)}, ${detail}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        s.card,
        {
          gap: 6,
          backgroundColor: c.card,
          borderColor: c.line,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text
        numberOfLines={2}
        style={[s.strong, { color: c.text }, side(title)]}
      >
        {title}
      </Text>
      <Status status={status} />
      <Text style={[s.small, { color: c.muted }]}>{detail}</Text>
    </Pressable>
  );
}

const names: Record<string, [string, "running" | "done" | "failed" | "muted"]> =
  {
    WAITING: ["Waiting for your computer", "muted"],
    DRAFT: ["Draft", "muted"],
    PLANNED: ["Planned", "muted"],
    WAITING_APPROVAL: ["Needs your yes on the computer", "muted"],
    QUEUED: ["In the queue", "muted"],
    PREPARING_WORKSPACE: ["Starting", "running"],
    RUNNING: ["Running", "running"],
    NEEDS_INPUT: ["Needs you on the computer", "muted"],
    BLOCKED: ["Stopped, the computer restarted", "failed"],
    VERIFYING: ["Checking", "running"],
    REVIEW_REQUIRED: ["Done, changes to review", "done"],
    FAILED: ["Failed", "failed"],
    COMPLETED: ["Done", "done"],
    CANCELLED: ["Stopped", "muted"],
  };
const statusName = (status: string) => names[status]?.[0] ?? status;
export function Status({ status }: { status: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: c[names[status]?.[1] ?? "muted"],
        }}
      />
      <Text style={[s.small, { color: c.text, flexShrink: 1 }]}>
        {statusName(status)}
      </Text>
    </View>
  );
}
export function Loading() {
  const c = useColors();
  return (
    <ActivityIndicator
      accessibilityLabel="Loading"
      color={c.muted}
      style={{ padding: 32 }}
    />
  );
}

const s = StyleSheet.create({
  bar: {
    minHeight: 48,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  page: {
    flexGrow: 1,
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    padding: 20,
    gap: 16,
  },
  footer: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  title: { fontSize: 30, fontWeight: "700" },
  heading: { fontSize: 19, fontWeight: "600", marginTop: 8 },
  big: { fontSize: 22, fontWeight: "600", lineHeight: 30 },
  text: { fontSize: 16, lineHeight: 24 },
  mono: {
    fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }),
    fontSize: 14,
  },
  code: { padding: 12, marginVertical: 6, borderWidth: 1, borderRadius: 11 },
  strong: { fontSize: 16, fontWeight: "600", flexShrink: 1 },
  small: { fontSize: 14, lineHeight: 20 },
  card: { padding: 16, gap: 14, borderRadius: 14, borderWidth: 1 },
  button: {
    minHeight: 50,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: 11,
    borderWidth: 1,
  },
  link: { minHeight: 44, minWidth: 44, justifyContent: "center" },
  field: {
    padding: 12,
    fontSize: 16,
    borderWidth: 1,
    borderRadius: 11,
    textAlignVertical: "top",
  },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 11,
  },
});
