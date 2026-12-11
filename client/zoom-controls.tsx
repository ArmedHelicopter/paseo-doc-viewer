import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import type { ZoomMode, ZoomState, ZoomSteps } from "../shared/zoom";
import { stepZoom, zoomText } from "../shared/zoom";
import { ToolbarButton, type Styles } from "./ui";

const LABELS: Record<ZoomMode, string> = {
  "fit-width": "Fit width",
  "fit-page": "Fit page",
  "fit-height": "Fit height",
  manual: "Manual",
};

export function ZoomControls({ zoom, displayScale, modes, steps, defaultMode, theme, styles, labeled, onChange }: {
  zoom: ZoomState;
  displayScale: number;
  modes: readonly ZoomMode[];
  steps: ZoomSteps;
  defaultMode: ZoomMode;
  theme: PluginTheme;
  styles: Styles;
  labeled: boolean;
  onChange(zoom: ZoomState): void;
}) {
  const [open, setOpen] = useState(false);
  const options = useMemo(() => modes.map((mode) => ({ mode, label: LABELS[mode] })), [modes]);
  return <View style={[styles.toolbarGroup, { flexWrap: "wrap", rowGap: 4, maxWidth: "100%" }]}>
    <View>
      <ToolbarButton theme={theme} styles={styles} label={labeled ? LABELS[zoom.mode] : undefined} icon="Scan"
        accessibilityLabel={`Zoom mode: ${LABELS[zoom.mode]}`} expanded={open} onPress={() => setOpen(!open)} />
      {open ? <View style={[styles.card, { position: "absolute", top: styles.controlSize + 4, right: 0, zIndex: 10, padding: 4, minWidth: 140 }]}>
        {options.map((option) => <Pressable key={option.mode} accessibilityRole="button"
          accessibilityLabel={`${option.label} zoom`} accessibilityState={{ selected: zoom.mode === option.mode }}
          aria-pressed={zoom.mode === option.mode}
          onPress={() => { onChange({ mode: option.mode, scale: zoom.mode === "manual" ? zoom.scale : 1 }); setOpen(false); }}
          style={[styles.button, { justifyContent: "flex-start", borderColor: "transparent", backgroundColor: zoom.mode === option.mode ? theme.colors.surface2 : "transparent" }]}>
          <Text style={styles.buttonText}>{option.label}</Text>
        </Pressable>)}
      </View> : null}
    </View>
    <ToolbarButton theme={theme} styles={styles} icon="ZoomOut" accessibilityLabel="Zoom out"
      disabled={zoom.mode === "manual" && zoom.scale <= steps[0]!}
      onPress={() => onChange(stepZoom(zoom, -1, steps))} />
    {labeled ? <Text style={[styles.label, { minWidth: 44, textAlign: "center" }]}>{zoomText({ mode: "manual", scale: displayScale })}</Text> : null}
    <ToolbarButton theme={theme} styles={styles} icon="ZoomIn" accessibilityLabel="Zoom in"
      disabled={zoom.mode === "manual" && zoom.scale >= steps[steps.length - 1]!}
      onPress={() => onChange(stepZoom(zoom, 1, steps))} />
    <ToolbarButton theme={theme} styles={styles} accessibilityLabel="Reset zoom" disabled={zoom.mode === defaultMode && zoom.scale === 1}
      onPress={() => onChange({ mode: defaultMode, scale: 1 })} icon="RotateCcw" />
  </View>;
}
