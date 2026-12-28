import { DefaultSpeed, VolumeRange } from '../../shared/SettingsControls';
import { LayoutSettings, LayoutReset, useLayoutSettings, DownloadNotificationSettings, PlaybackAutomationSettings } from '../../shared/LayoutSettings';
import { VisibilitySettings } from "../../shared/VisibilitySettings";
import React from "react";
import { platformKeys } from '../../shared/shortcuts';
import { Volume2, FastForward } from "lucide-react";
import { ExtensionSettings } from "../../shared/types";
import { TranslationSchema } from "../../shared/i18n";

interface GeneralSettingsProps {
  settings: ExtensionSettings;
  onUpdateSettings: (newSettings: Partial<ExtensionSettings>) => void;
  t: TranslationSchema;
}

export const GeneralSettings: React.FC<GeneralSettingsProps> = ({
  settings,
  onUpdateSettings,
  t,
}) => {
  const layout = useLayoutSettings();

  return (
    <div className="settings-section">
      <div className="card">
        <DefaultSpeed language={settings.language} value={settings.defaultSpeed}
          onChange={defaultSpeed => onUpdateSettings({ defaultSpeed })} />
      </div>
      <VisibilitySettings surface="dashboard" settings={settings} onUpdateSettings={onUpdateSettings} />
      <PlaybackAutomationSettings surface="dashboard" settings={settings} onUpdateSettings={onUpdateSettings} />
      <DownloadNotificationSettings surface="dashboard" settings={settings} onUpdateSettings={onUpdateSettings} />
      <LayoutSettings model={layout} surface="dashboard" language={settings.language} />

      {/* Default Volume Level */}
      <div className="card">
        <div className="card-title">
          <Volume2 size={16} color="var(--accent)" />
          <span>{t.options.general.volumeTitle}</span>
        </div>
        <p className="card-desc">
          {t.options.general.volumeDesc}
        </p>

        <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 4 }}>
          <VolumeRange value={settings.defaultVolume} label={t.content.tooltips.volumeSlider} onChange={defaultVolume => onUpdateSettings({defaultVolume})} />
          <span style={{ fontFamily: "var(--font-mono)", fontWeight: 700, minWidth: 44 }}>
            {Math.round(settings.defaultVolume * 100)}%
          </span>
        </div>
      </div>

      {/* Skip & Seek Step */}
      <div className="card">
        <div className="card-title">
          <FastForward size={16} color="var(--accent)" />
          <span>{t.options.general.seekTitle}</span>
        </div>
        <p className="card-desc">
          {platformKeys(t.options.general.seekDesc)}
        </p>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 4 }}>
          {[5, 10, 15, 30].map((sec) => (
            <button
              key={sec}
              onClick={() => onUpdateSettings({ tapSeekSeconds: sec })}
              className="btn-outline"
              style={{
                borderColor: settings.tapSeekSeconds === sec ? "var(--accent)" : undefined,
                background: settings.tapSeekSeconds === sec ? "var(--accent-light)" : undefined,
                color: settings.tapSeekSeconds === sec ? "var(--accent)" : undefined,
                minWidth: 70,
                justifyContent: "center",
              }}
            >
              {sec} {t.options.general.secondsUnit}
            </button>
          ))}
        </div>
      </div>
      <LayoutReset model={layout} language={settings.language} />
    </div>
  );
};
