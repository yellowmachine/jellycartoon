/**
 * A form brought into view. Already whole on screen, left where it is: a jump of a few pixels to
 * centre it bothers more than it helps. Fitting, the whole form in the middle of what is seen
 * (under the fixed header, above the keyboard), not its «Guardar». Taller than that, the end that
 * matters: `start` to fill a new one from the top, `end` to change one and save, with «Guardar» at
 * the bottom of the screen and the top cut off. Never centred when it does not fit: that cuts both.
 */
export function showForm(
	el: HTMLElement | undefined,
	end: 'start' | 'end',
	behavior: ScrollBehavior = 'auto'
) {
	if (!el) return;
	// The same 1rem the forms leave under the header with scroll-mt.
	const margin = 16;
	const header = parseFloat(getComputedStyle(el).getPropertyValue('--header-h')) || 0;
	const view = window.visualViewport;
	const viewTop = view?.offsetTop ?? 0;
	const top = Math.max(header, viewTop) + margin;
	const bottom = viewTop + (view?.height ?? window.innerHeight) - margin;
	const box = el.getBoundingClientRect();
	if (box.top >= top && box.bottom <= bottom) return;
	const room = bottom - top;
	const by =
		box.height <= room
			? box.top - (top + (room - box.height) / 2)
			: end === 'start'
				? box.top - top
				: box.bottom - bottom;
	window.scrollBy({ top: by, behavior });
}

/**
 * The same, as an attachment on the form itself, when it appears: `{@attach shownForm('end')}`.
 * Its arguments read in the markup (`shownForm(draft.id ? 'end' : 'start', draft.id)`), so another
 * one opened in the same form is brought into view again. After the browser lays it out.
 */
export const shownForm =
	(end: 'start' | 'end', _which?: unknown, behavior: ScrollBehavior = 'smooth') =>
	(el: HTMLElement) => {
		const frame = requestAnimationFrame(() => showForm(el, end, behavior));
		return () => cancelAnimationFrame(frame);
	};
