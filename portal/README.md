# Nova for the Portal

A small Android app that opens Nova full screen, sideways or upright, on a Facebook/Meta Portal 10" (2nd gen).

- `Nova-Portal.apk`: the app to install
- `assets/portal.js`: which pages show, the layout, and the smart home touch page. The app loads this from GitHub Pages, so changes here reach the Portal without reinstalling
- `src/`: the app itself
- `build.sh`: rebuilds the app

The signing key (`nova.p12`) is deliberately not in here. It's in Nova-Portal-source.zip. Put it in this folder before
building, or the new version won't install over the old one.
