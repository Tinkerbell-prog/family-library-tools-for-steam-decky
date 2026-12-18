// The plugin's optional background features, shown in the host's plugin menu and, in Big
// Picture, in a dialog opened from the Family Library page.
import { useEffect, useState } from 'react';
import { ConfirmModal, Field, HOST_TEXT, showModal, Toggle } from '../host';
import { background, newCount, refreshSettingDefaults } from './shared';
import { windowOf } from './gamepad-view';
import { getStoredSettings, libraryTabBlockedBy, onSettingsChange, setSetting, type SettingName } from './settings';
import { PANEL_STYLES } from './styles';

// A setting with its switch beside the name and the description across the full width below.
// The switch sits in the label row, so the Field has no side column to squeeze the description.
const SettingToggle = ({
	label,
	description,
	value,
	disabled,
	onChange,
}: {
	label: string;
	description: string;
	value: boolean;
	disabled?: boolean;
	onChange: (on: boolean) => void;
}) => (
	<Field
		disabled={disabled}
		description={description}
		label={
			<span className="flt-setting-row">
				<span>{label}</span>
				<Toggle value={value} disabled={disabled} onChange={onChange} />
			</span>
		}
	/>
);

export const PluginSettings = () => {
	const [settings, setSettings] = useState(getStoredSettings);
	// Follow changes made elsewhere, and check again whether anything rules the tab out (on Decky,
	// TabMaster may have been installed or removed since Steam started).
	useEffect(() => {
		const off = onSettingsChange(() => setSettings(getStoredSettings()));
		refreshSettingDefaults();
		return off;
	}, []);
	const toggle = (name: SettingName) => (on: boolean) => {
		setSetting(name, on);
		setSettings(getStoredSettings());
		background.apply();
		newCount.apply();
	};
	const tabBlockedBy = libraryTabBlockedBy();
	return (
		<>
			<style>{PANEL_STYLES}</style>
			<SettingToggle
				label="Load my family library when Steam starts"
				description="The Family Library page opens instantly instead of loading first. The library is kept in memory only and cleared when Steam closes. Use Refresh on the page to reload it. This doesn't look up install sizes."
				value={settings.backgroundLibrary}
				onChange={toggle('backgroundLibrary')}
			/>
			<SettingToggle
				label="Look up install sizes in the background"
				description="Needs the option above. About a minute after Steam starts, sizes for the games in your library are looked up slowly, most copies first, and saved for 30 days. It pauses while the Family Library page is loading sizes and stops once every game is done."
				value={settings.backgroundLibrary && settings.backgroundSizes}
				disabled={!settings.backgroundLibrary}
				onChange={toggle('backgroundSizes')}
			/>
			<SettingToggle
				label="Count new family games"
				description={`As soon as Steam starts and every 6 hours after that, checks your family's game list and shows how many games joined since you last opened the page, ${HOST_TEXT.countPlaces}. Opening the page clears the count.`}
				value={settings.newCount}
				onChange={toggle('newCount')}
			/>
			<SettingToggle
				label={`Use the list layout in ${HOST_TEXT.gamepadMode}`}
				description="Shows the Family Library page as a detailed list with its filters beside it, as on the desktop, instead of game tiles like Steam's library."
				value={settings.listLayout}
				onChange={toggle('listLayout')}
			/>
			<SettingToggle
				label={`Add a Family Library tab in ${HOST_TEXT.gamepadMode}`}
				description={
					tabBlockedBy
						? `Not available while ${tabBlockedBy} is installed, since it manages the library tabs itself.`
						: "Adds a Family Library tab after the library's own tabs, with the same game tiles as the page."
				}
				value={settings.libraryTab}
				disabled={!!tabBlockedBy}
				onChange={toggle('libraryTab')}
			/>
		</>
	);
};

// parent: an element in the window to open in. Without one the host may look for the desktop
// window, which fails in Big Picture. Steam's dialogs take the window itself.
export function showSettingsDialog(parent?: EventTarget) {
	showModal(
		<ConfirmModal bAlertDialog strTitle="Family Library Tools settings" strOKButtonText="Done">
			<PluginSettings />
		</ConfirmModal>,
		windowOf(parent),
		{ strTitle: 'Family Library Tools settings', bHideMainWindowForPopouts: false },
	);
}
