// The Family Library Tools logo, drawn inline so it needs no image files.
// Mark: the roof and three overlapping circles, for dark backgrounds.
const MarkShapes = () => (
	<>
		<path d="M7 27 L32 7 L57 27" fill="none" stroke="#66c0f4" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
		<circle cx="24.5" cy="37" r="11" fill="#66c0f4" fillOpacity=".92" />
		<circle cx="39.5" cy="37" r="11" fill="#1a9fff" fillOpacity=".9" />
		<circle cx="32" cy="49.5" r="11" fill="#2a475e" fillOpacity=".95" />
		<circle cx="32" cy="41.5" r="5.5" fill="#ffc440" stroke="#1b2838" strokeWidth="2.2" />
	</>
);

// The bare mark, for small sizes such as the host's plugin menu.
export const LogoMark = ({ size = 16 }: { size?: number }) => (
	<svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
		<MarkShapes />
	</svg>
);

// The mark on its rounded tile, as in the browser extension and store listings.
export const LogoTile = ({ size = 40, className }: { size?: number; className?: string }) => (
	<svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
		<rect x="0" y="0" width="64" height="64" rx="14.08" fill="#1b2838" />
		<rect x="0.5" y="0.5" width="63" height="63" rx="13.58" fill="none" stroke="#2a475e" strokeWidth="1" />
		<g transform="translate(6.4 6.08) scale(0.8)">
			<MarkShapes />
		</g>
	</svg>
);
