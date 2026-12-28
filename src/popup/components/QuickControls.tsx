import { DefaultSpeed, VolumeRange } from '../../shared/SettingsControls';
import { LayoutSettings, LayoutReset, useLayoutSettings, DownloadNotificationSettings, PlaybackAutomationSettings } from '../../shared/LayoutSettings';
import { VisibilitySettings } from "../../shared/VisibilitySettings";
import { platformKeys } from '../../shared/shortcuts';
import React from "react";
import { Volume2, VolumeX, Zap } from "lucide-react";
import { ExtensionSettings } from "../../shared/types";
import { TranslationSchema } from "../../shared/i18n";

interface QuickControlsProps {
  settings: ExtensionSettings;
  onUpdateSettings: (newSettings: Partial<ExtensionSettings>) => void;
  t: TranslationSchema;
}

export const QuickControls: React.FC<QuickControlsProps> = ({
  settings,
  onUpdateSettings,
  t,
}) => {
  const layout = useLayoutSettings();
  const toggleMute = () => {
    if (settings.defaultVolume > 0) {
      onUpdateSettings({ defaultVolume: 0 });
    } else {
      onUpdateSettings({ defaultVolume: 1 });
    }
  };

  return (
    <div className="popup-body">
      <div className="section-card">
        <DefaultSpeed language={settings.language} value={settings.defaultSpeed}
          onChange={defaultSpeed => onUpdateSettings({ defaultSpeed })} />
      </div>
      <VisibilitySettings settings={settings} onUpdateSettings={onUpdateSettings} />
      <PlaybackAutomationSettings settings={settings} onUpdateSettings={onUpdateSettings} />
      <DownloadNotificationSettings settings={settings} onUpdateSettings={onUpdateSettings} />
      <LayoutSettings model={layout} language={settings.language} />

      {/* Volume Control */}
      <div className="section-card">
        <div className="section-title">
          <span className="settings-label">
            {settings.defaultVolume > 0 ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}{" "}
            {t.popup.quickControls.defaultVolume}
          </span>
          <span className="volume-badge">{Math.round(settings.defaultVolume * 100)}%</span>
        </div>
        <div className="volume-control-wrap">
          <button
            className="icon-button"
            onClick={toggleMute}
            title={settings.defaultVolume > 0 ? t.popup.quickControls.mute : t.popup.quickControls.unmute}
          >
            {settings.defaultVolume > 0 ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <VolumeRange value={settings.defaultVolume} label={t.content.tooltips.volumeSlider} onChange={defaultVolume => onUpdateSettings({defaultVolume})} />
        </div>
      </div>

      {/* Feature Toggles */}
      <div className="section-card">
        <div className="section-title">
          <span className="settings-label">
            <Zap size={16} aria-hidden="true" /> {t.popup.quickControls.smartIntegrations}
          </span>
        </div>

        <div className="toggle-row">
          <div className="toggle-info">
            <span className="toggle-label">{t.popup.quickControls.globalShortcuts}</span>
            <span className="toggle-desc">{platformKeys(t.popup.quickControls.globalShortcutsDesc)}</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.enableShortcuts}
              onChange={(e) => onUpdateSettings({ enableShortcuts: e.target.checked })}
            />
            <span className="slider-toggle" />
          </label>
        </div>

        <div className="toggle-row">
          <div className="toggle-info">
            <span className="toggle-label">{t.popup.quickControls.smoothScrubbing}</span>
            <span className="toggle-desc">{t.popup.quickControls.smoothScrubbingDesc}</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.smoothScrubbing}
              onChange={(e) => onUpdateSettings({ smoothScrubbing: e.target.checked })}
            />
            <span className="slider-toggle" />
          </label>
        </div>
      </div>
      <LayoutReset model={layout} language={settings.language} />
    </div>
  );
};
