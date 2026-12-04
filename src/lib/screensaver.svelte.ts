/**
 * When the TV view was last used, for its screensaver (TvScreensaver): any key, the gamepad or the
 * mouse. The press that wakes it does nothing else.
 */
class Screensaver {
	shown = $state(false);
	last = Date.now();

	/** Someone there. True if it was showing: that press only takes it away. */
	touch() {
		this.last = Date.now();
		if (!this.shown) return false;
		this.shown = false;
		return true;
	}
}

export const screensaver = new Screensaver();
