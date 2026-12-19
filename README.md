# Changkai Chen

English-first bilingual academic website. Public website: https://ironchen1.github.io/

The main branch root is published with GitHub Pages. A custom domain can be connected after registration. No geographic filtering or visitor authentication is implemented in this website.

HTML, CSS, portrait and downloadable academic materials are included.

## Interactive binary black hole waveform

Open `index.html#waveform` or `zh.html#waveform` directly. The demo runs in the browser, including the WebGL 2 scene, its Canvas 2D fallback, local fonts, audio and CSV export. No server or network API is required.

The bank in `assets/waveforms.js` contains face-on amplitude and unwrapped phase for seven mass ratios, computed with [ripple](https://arxiv.org/abs/2302.05329) and [IMRPhenomD](https://arxiv.org/abs/1508.07253). The model uses nonspinning quasi-circular binaries, detector-frame masses and the dominant mode at a luminosity distance of 400 Mpc. The complex strain has zero phase at its amplitude maximum. Samples are spaced by 0.5 GM/c³. The displayed interval is −720 to +56 GM/c³. Earlier data drive the illustrative outgoing wavefronts.

At fixed dimensionless time, strain scales with total mass, duration scales with mass and frequency scales inversely. The plus and cross factors are (1 + cos² ι)/2 and cos ι. The scene uses half the dominant phase in inspiral. Orbital separation, lensing, horizon shapes and visual propagation speed are schematic. The audio plays the full plus polarisation with normalised volume and a short taper. The CSV contains both physical polarisations, time in seconds and frequency in Hz for the entire displayed signal, independent of zoom.

To regenerate, use an isolated Python 3.12 environment with `ripplegw==0.5.1`, `jax==0.8.2` and NumPy. Run `python tools/build_waveforms.py` from the checkout. The website itself has no Python dependency.
