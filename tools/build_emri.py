"""Generate the browser bank with FastEMRIWaveforms 2.0.0 on CPU."""
from pathlib import Path
import json
import os

import numpy as np
from scipy.integrate import cumulative_trapezoid
from few.waveform import FastKerrEccentricEquatorialFlux
from few.utils.constants import MTSUN_SI, YRSID_SI
from few.utils.geodesic import get_fundamental_frequencies, get_kerr_geo_constants_of_motion
from few.utils.mappings.kerrecceq import kerrecceq_forward_map

M1, M2, SPIN, P0 = 1.e6, 10., .9, 7.
DT, LENGTH = 2., 3600
DAYS = [0, 180, 320]
ANGLES = [15, 45, 75, 90]
ECC = [.1, .3, .5]
TAU = 2*np.pi


def orbit(p, e, phase_phi, phase_r):
    """Schematic source-plane track, with equatorial geodesic periodic corrections.

    Numerically integrate dt/dchi and dphi/dchi along the first geodesic of
    the window. Use FEW's evolving p, e and secular phases throughout.
    """
    a, b, c = SPIN, float(p[0]), float(e[0])
    E, L, _ = get_kerr_geo_constants_of_motion(a,b,c,1.)
    chi = np.linspace(0,TAU,4097)
    u = 1+c*np.cos(chi)
    r = b/u
    r3 = 2/(1-E*E)-2*b/(1-c*c)
    dchi = np.sqrt((1-E*E)*b*(b-u*r3)/(1-c*c))
    P = (E*(r*r+a*a)-a*L)/(r*r-2*r+a*a)
    t = cumulative_trapezoid(((r*r+a*a)*P+a*(L-a*E))/dchi,chi,initial=0.)
    phi = cumulative_trapezoid((a*P+L-a*E)/dchi,chi,initial=0.)
    om,_,wr = get_fundamental_frequencies(a,b,c,1.)
    np.testing.assert_allclose([phi[-1]/t[-1],TAU/t[-1]],[om,wr],rtol=1e-7)
    radial_clock = (phase_r % TAU)*t[-1]/TAU
    radii = p/(1+e*np.cos(np.interp(radial_clock,t,chi)))
    angles = phase_phi+np.interp(radial_clock,t,phi-om*t)
    return radii, angles


def generate():
    # Optional local HDF5 can retain just the two bracketing z slices of
    # region A. Standard installations use FEW's full, registered file.
    file = os.environ.get('EMRI_AMPLITUDE_FILE')
    wf = FastKerrEccentricEquatorialFlux(
        amplitude_kwargs={'filename':file} if file else {}, force_backend='cpu')
    assert type(wf.amplitude_generator).__name__ == 'AmpInterpKerrEccEq'
    bank = dict(mass=M1,secondary=M2,spin=SPIN,distance=1,dt=DT,days=DAYS,
                views=ANGLES,ecc=ECC,series=[])
    samples = np.arange(0,LENGTH+1,DT)
    for e0 in ECC:
        epochs = np.array(DAYS)*86400.
        long = wf.inspiral_generator(M1,M2,SPIN,P0,e0,1.,dt=DT,T=1.,
                                    new_t=epochs,upsample=True,err=1e-11)
        assert np.all(np.diff(long[1])<0)
        records = []
        for day,(_,p0,ec,_,az,_,rad) in zip(DAYS,zip(*long),strict=True):
            params = M1,M2,SPIN,p0,ec,1.
            kw = dict(Phi_phi0=az%TAU,Phi_r0=rad%TAU,T=(LENGTH+5)/YRSID_SI,dt=DT)
            t,p,e,x,ph,_,pr = wf.inspiral_generator(
                *params,**kw,new_t=samples,upsample=True,err=1e-11)
            _,_,_,z,mask = kerrecceq_forward_map(
                SPIN*np.ones_like(p),p,e,x,return_mask=True,kind='amplitude')
            assert mask.all() and np.all((z>=10/32)&(z<=11/32))
            r,ang = orbit(p,e,ph,pr)
            freq = np.gradient(ph,t)*1000/np.pi
            assert np.all(freq>0) and len(t)==len(samples)
            np.testing.assert_allclose(freq[0],get_fundamental_frequencies(
                SPIN,p0,ec,1.)[0]*1000/(np.pi*MTSUN_SI*(M1+M2)),rtol=3e-5)
            record = dict(p=round(p0,5),e=round(ec,6),radius=r.round(5).tolist(),
                          phi=ang.round(6).tolist(),freq=freq.round(6).tolist(),views=[])
            for angle in ANGLES:
                h = wf(*params,np.deg2rad(angle),0.,**kw,dist=1.,
                       mode_selection_threshold=1e-5)[:len(samples)]
                assert len(h)==len(t) and np.all(np.isfinite(h)) and max(abs(h))>0
                record['views'].append(dict(n=int(wf.num_modes_kept),
                    plus=(h.real*1e22).round(7).tolist(),
                    cross=(-h.imag*1e22).round(7).tolist()))
            print(e0,day,round(p0,4),round(ec,5),round(freq[0],4),
                  [v['n'] for v in record['views']],flush=True)
            records.append(record)
        bank['series'].append(records)
    return bank


if __name__ == '__main__':
    target=Path(__file__).resolve().parents[1]/'assets'/'emri-data.js'
    target.write_text('// FEW 2.0.0 / FastKerrEccentricEquatorialFlux / strain in 1e-22\n'
                      'window.emriBank = '+json.dumps(generate(),separators=(',',':'),
                                                      allow_nan=False)+';\n',encoding='utf8')
