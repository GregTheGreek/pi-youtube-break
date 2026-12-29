import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Http } from "@earendil-works/pi-roam/v1/server";
import { CredentialFlows } from "@earendil-works/pi-roam/v1/server/auth";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { serveAccounts } from "./accounts.server.ts";
import { Playback } from "./plugin.ts";
import { googleSignIn } from "./sign-in.server.ts";

export default defineFacet((host, self) => {
	self.contribute(CredentialFlows, [googleSignIn]);
	serveAccounts(host);
	self.contribute(Preferences, [Playback]);
	self.contribute(Http, { csp: { "frame-src": ["https://www.youtube-nocookie.com"] } });
});
