"""Generate the local, small, nonspinning IMRPhenomD bank. No network needed at run time."""
from pathlib import Path
import os,json
here=Path(__file__).resolve().parent
os.environ.update(JAX_ENABLE_X64='True',OPENBLAS_NUM_THREADS='1',OMP_NUM_THREADS='1')
import numpy as np
import jax.numpy as jnp
import ripplegw
from ripplegw.constants import MTSUN
def window(x):
    x=np.clip(x,0.,1.)
    return x*x*x*(10.-15.*x+6.*x*x)
def compute(q, n=262144,dt=.5,lo=.003):
    # f in Hz, t in seconds, observer-frame masses in solar masses, distance in Mpc
    M=60.
    T=M*MTSUN
    eta=q/(q+1.)**2
    df=1./(dt*T*n)
    freq=np.arange(1,int(.21/(df*T))+1)*df
    params=dict(M_c=M*eta**.6,eta=eta,s1_z=0.,s2_z=0.,d_L=400.,phase_c=0.,iota=0.)
    wf=ripplegw.waveform('IMRPhenomD',f_ref=20.)
    polarizations=wf(jnp.asarray(freq),params)
    hp=np.asarray(polarizations['p'])
    hc=np.asarray(polarizations['c'])
    assert np.isfinite(hp).all() and np.allclose(-1j*hp,hc,rtol=1e-10,atol=0.)
    # Face-on h+ + i h_cross, analytic positive-frequency signal
    taper=window((freq*T-lo)/.003)*window((.2-freq*T)/.04)
    h=np.fft.ifft(np.r_[0, (hp+1j*hc)*taper],n=n)*n*df*1e21
    peak=np.argmax(np.abs(h))
    a=np.abs(h[(peak+np.arange(-1,2))%n])
    offset=.5*(a[0]-a[2])/(a[0]-2*a[1]+a[2])
    h=np.fft.ifft(np.r_[0,(hp+1j*hc)*taper*np.exp(2j*np.pi*freq*offset*dt*T)],n=n)*n*df*1e21
    idx=np.arange(int(-1024/dt),int(56/dt)+1)
    t=idx*dt
    z=h[(idx+peak)%n]
    amp=np.abs(z)
    phase=np.unwrap(np.angle(z))
    phase-=phase[t==0][0]
    F=np.gradient(phase,dt)/(2*np.pi*T)
    assert np.isfinite(F).all() and (amp>0).all()
    assert t[amp.argmax()] == 0. and np.all(F > 0.)
    print(f'q={q:g}    peak amplitude={amp.max():.4f}e-21    peak-time frequency={F[t==0][0]:.2f} Hz')
    return t,amp,phase
if __name__=='__main__':
    bank={}
    for q in [1,1.5,2,3,4,6,8]:
        t,amp,phase=compute(q)
        bank[str(q)]=[amp.round(7).tolist(),phase.round(7).tolist()]
    payload = {
        "mass":60, "distance":400, "solarTime":MTSUN, "start":-1024, "end":56,
        "step":0.5, "modes":bank
    }
    js = ("// IMRPhenomD, ripplegw 0.5.1. For each q: amplitude in 1e-21, phase in radians.\n"
          "window.chirpBank = " + json.dumps(payload,separators=(',',':')) + ";\n")
    (here.parent/'assets'/'waveforms.js').write_bytes(js.encode('utf8'))
