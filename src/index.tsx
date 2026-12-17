// Family Library Tools for Steam: Decky Loader plugin entry.
// Adds a Family Library page to Steam's Game Mode, family copy counts to Steam's store pages, and a
// panel in the Quick Access menu that opens the page and holds the optional background loading and
// new games count settings.
import { useEffect, useState } from 'react';
import { definePlugin, routerHook } from '@decky/api';
import { ButtonItem, Navigation, PanelSection, PanelSectionRow, staticClasses } from '@decky/ui';
import { FamilyLibrary } from './steam-ui/FamilyLibrary';
import { LogoMark } from './steam-ui/logo';
import { NewCountBadge } from './steam-ui/count-badge';
import { currentRequest, onRequest, openFamilyLibrary, PAGE_ROUTE } from './steam-ui/navigation';
import { background, init, newCount } from './steam-ui/shared';
import { PluginSettings } from './steam-ui/plugin-settings';
import { startStorePages } from './store-pages';

// Game Mode's own button bar covers the bottom of the page, so the page's footer is hidden here.
// Its parts are elsewhere on Decky: the unofficial notice in the Quick Access panel, Support this
// project in the page's Options menu, and the version in Decky's plugin list.
const PAGE_STYLES = '.flt-page footer.footer { display: none; }';

const FamilyLibraryPage = () => {
	const [req, setReq] = useState(currentRequest);
	useEffect(() => onRequest(setReq), []);
	return (
		<div className="flt-page" style={{ height: '100%' }}>
			<style>{PAGE_STYLES}</style>
			<FamilyLibrary key={req.seq} initialQuery={req.query} />
		</div>
	);
};

const Panel = () => (
	<>
		<PanelSection>
			<PanelSectionRow>
				<ButtonItem
					layout="below"
					description="Copy counts, owner filters, a random picker, install sizes and CSV export for your Steam Family. Unofficial, not affiliated with Valve."
					onClick={() => {
						openFamilyLibrary();
						Navigation.CloseSideMenus();
					}}
				>
					Open Family Library <NewCountBadge />
				</ButtonItem>
			</PanelSectionRow>
		</PanelSection>
		<PanelSection title="Settings">
			<PluginSettings />
		</PanelSection>
	</>
);

export default definePlugin(() => {
	routerHook.addRoute(PAGE_ROUTE, FamilyLibraryPage, { exact: true });
	init().then(() => {
		background.startup();
		newCount.startup();
	});
	const stopStorePages = startStorePages();

	return {
		name: 'Family Library Tools for Steam',
		titleView: <div className={staticClasses.Title}>Family Library Tools</div>,
		icon: <LogoMark size={20} />,
		content: <Panel />,
		onDismount() {
			background.dispose();
			newCount.dispose();
			stopStorePages();
			routerHook.removeRoute(PAGE_ROUTE);
		},
	};
});
