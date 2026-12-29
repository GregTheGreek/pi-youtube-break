import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Http } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { Playback } from "./plugin.ts";

export default defineFacet((_host, self) => {
	self.contribute(Preferences, [Playback]);
	self.contribute(Http, { csp: { "frame-src": ["https://www.youtube-nocookie.com"] } });
});
