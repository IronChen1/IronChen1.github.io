# Changkai Chen

English-first bilingual academic website. Public website: https://ironchen1.github.io/

The main branch root is published with GitHub Pages. A custom domain can be connected after registration. No geographic filtering or visitor authentication is implemented in this website.

HTML, CSS, portrait and downloadable academic materials are included.

## Eccentric Kerr EMRI waveforms

The English landing page is at / and Chinese at /zh.html. Both expose #waveform. No runtime API is needed. The scene uses WebGL 2 or Canvas 2D. The local data are produced with [FastEMRIWaveforms](https://github.com/BlackHolePerturbationToolkit/FastEMRIWaveforms) 2.0.0, specifically FastKerrEccentricEquatorialFlux, KerrEccEqFlux, AmpInterpKerrEccEq and InterpolatedModeSum.

To rebuild, install fastemriwaveforms==2.0.0 on Linux with Python 3.10, NumPy 2.2.6 and SciPy 1.15.3, then run python tools/build_emri.py. FEW's standard data files are KerrEccEqFluxData.h5 and ZNAmps_l10_m10_n55_DS2Outer.h5 from [the FEW archive](https://zenodo.org/records/15624459). The published bank used the full flux table and the two bracketing region A amplitude slices at z indices 10 and 11 (zero-based). The code checks that every sampled trajectory point is in this region and bracket. A standard rebuild can use the full table without configuration.

Each of three trajectories starts at p=7 with e=0.1, 0.3 or 0.5. Masses are 10⁶ and 10 solar masses. Spin is 0.9 and the orbit is equatorial and prograde. The three one-hour excerpts start on days 0, 180 and 320 with orbital elements and phases taken from the same long evolution. Separate FEW evaluations give four source-frame viewing angles per excerpt. Waveform samples are separated by 2 s. Plus is the real part and cross the negative imaginary part of FEW's complex output. The reference luminosity distance is 1 Gpc. Distance changes scale strain inversely at fixed masses, without a cosmological redshift conversion.

The reference frequency is twice the mean azimuthal frequency. The orbital picture uses the evolving elements and secular phases plus periodic corrections from the initial geodesic of each excerpt. The compact object is enlarged, and the wavefronts are illustrative. The CSV always exports one hour of data, even when zoomed. Audio plays the normalised plus signal at 20,000× speed with short fades.
