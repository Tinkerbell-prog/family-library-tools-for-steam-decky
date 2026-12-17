// The new games count, as a small blue pill beside "Family Library" on the library's button
// and Big Picture tab. Shows nothing when the count is off or zero.
import { useEffect, useState } from 'react';
import { newCount } from './shared';
import { countText } from './new-count';
import { COUNT_STYLES } from './styles';

export function NewCountBadge() {
	const [n, setN] = useState(newCount.count);
	useEffect(() => {
		setN(newCount.count());
		return newCount.subscribe(setN);
	}, []);
	if (n <= 0) return null;
	return (
		<>
			<style>{COUNT_STYLES}</style>
			<span className="flt-count" aria-label={n === 1 ? '1 new family game' : `${n} new family games`}>
				{countText(n)}
			</span>
		</>
	);
}
