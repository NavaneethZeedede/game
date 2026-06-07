// Web Audio API Synth Engine

class AudioEngine {
    constructor() {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.3; // Default volume
        this.masterGain.connect(this.ctx.destination);
        
        this.engineOscillator = null;
        this.engineGain = null;
    }

    resume() {
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    playShootSound() {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(800, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(100, this.ctx.currentTime + 0.1);
        
        gain.gain.setValueAtTime(0.5, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.1);
        
        osc.connect(gain);
        gain.connect(this.masterGain);
        
        osc.start();
        osc.stop(this.ctx.currentTime + 0.1);
    }

    playImpactSound() {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = 'square';
        osc.frequency.setValueAtTime(150, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, this.ctx.currentTime + 0.15);
        
        gain.gain.setValueAtTime(0.4, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.15);
        
        osc.connect(gain);
        gain.connect(this.masterGain);
        
        osc.start();
        osc.stop(this.ctx.currentTime + 0.15);
    }

    startEngineSound() {
        if (this.engineOscillator) return;
        
        this.engineOscillator = this.ctx.createOscillator();
        this.engineOscillator.type = 'sawtooth';
        this.engineOscillator.frequency.value = 40; // lower base pitch

        // Sub oscillator for more bass
        this.subOscillator = this.ctx.createOscillator();
        this.subOscillator.type = 'sine';
        this.subOscillator.frequency.value = 20;

        this.engineFilter = this.ctx.createBiquadFilter();
        this.engineFilter.type = 'lowpass';
        this.engineFilter.frequency.value = 150; // muffled rumble
        this.engineFilter.Q.value = 5;

        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0;
        
        this.engineOscillator.connect(this.engineFilter);
        this.subOscillator.connect(this.engineFilter);
        this.engineFilter.connect(this.engineGain);
        this.engineGain.connect(this.masterGain);
        
        this.engineOscillator.start();
        this.subOscillator.start();
    }

    updateEngineSound(speedRatio) {
        if (!this.engineOscillator) return;
        
        // Speed ratio from 0 to 1
        const freq = 40 + (speedRatio * 80);
        const subFreq = freq / 2;
        const filterFreq = 150 + (speedRatio * 800); // Opens up as you go faster
        const vol = 0.2 + (speedRatio * 0.3);
        
        this.engineOscillator.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.1);
        this.subOscillator.frequency.setTargetAtTime(subFreq, this.ctx.currentTime, 0.1);
        this.engineFilter.frequency.setTargetAtTime(filterFreq, this.ctx.currentTime, 0.1);
        this.engineGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.1);
    }

    stopEngineSound() {
        if (this.engineOscillator) {
            this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
            setTimeout(() => {
                if (this.engineOscillator) {
                    this.engineOscillator.stop();
                    this.subOscillator.stop();
                    this.engineOscillator.disconnect();
                    this.subOscillator.disconnect();
                    this.engineFilter.disconnect();
                    this.engineGain.disconnect();
                    this.engineOscillator = null;
                    this.subOscillator = null;
                    this.engineFilter = null;
                    this.engineGain = null;
                }
            }, 300);
        }
    }

    playCinematicMusic() {
        // Very simple ambient generative music
        const playChord = () => {
            if (this.stopMusicFlag) return;
            
            const root = 220; // A3
            const freqs = [root, root * 1.5, root * 2, root * 2.5]; // A major 7ish vibe, uplifting
            
            freqs.forEach((f, i) => {
                const osc = this.ctx.createOscillator();
                const gain = this.ctx.createGain();
                
                osc.type = 'sine';
                osc.frequency.value = f + (Math.random() * 2 - 1); // slight detune
                
                gain.gain.setValueAtTime(0, this.ctx.currentTime);
                gain.gain.linearRampToValueAtTime(0.1 / freqs.length, this.ctx.currentTime + 2);
                gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 6);
                
                osc.connect(gain);
                gain.connect(this.masterGain);
                
                osc.start();
                osc.stop(this.ctx.currentTime + 6);
            });
            
            this.musicTimer = setTimeout(playChord, 4000);
        };
        
        this.stopMusicFlag = false;
        playChord();
    }

    stopCinematicMusic() {
        this.stopMusicFlag = true;
        clearTimeout(this.musicTimer);
    }

    playHornSound() {
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(400, this.ctx.currentTime);
        
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(410, this.ctx.currentTime);
        
        gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.35);
        
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(this.masterGain);
        
        osc1.start();
        osc2.start();
        osc1.stop(this.ctx.currentTime + 0.35);
        osc2.stop(this.ctx.currentTime + 0.35);
    }

    playSirenSound() {
        if (this.sirenActive) return;
        this.sirenActive = true;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, this.ctx.currentTime);
        
        const wobble = this.ctx.createOscillator();
        const wobbleGain = this.ctx.createGain();
        wobble.frequency.value = 2.5; 
        wobbleGain.gain.value = 200; 
        
        wobble.connect(wobbleGain);
        wobbleGain.connect(osc.frequency);
        
        gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 1.2);
        
        osc.connect(gain);
        gain.connect(this.masterGain);
        
        wobble.start();
        osc.start();
        
        wobble.stop(this.ctx.currentTime + 1.2);
        osc.stop(this.ctx.currentTime + 1.2);
        
        setTimeout(() => {
            this.sirenActive = false;
        }, 1200);
    }

    playSpeechSound() {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(300 + Math.random() * 200, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(150, this.ctx.currentTime + 0.15);
        
        gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.15);
        
        osc.connect(gain);
        gain.connect(this.masterGain);
        
        osc.start();
        osc.stop(this.ctx.currentTime + 0.15);
    }

    playFootstepSound() {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(80, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(20, this.ctx.currentTime + 0.08);
        
        gain.gain.setValueAtTime(0.18, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.08);
        
        osc.connect(gain);
        gain.connect(this.masterGain);
        
        osc.start();
        osc.stop(this.ctx.currentTime + 0.08);
    }

    startTrafficRumble() {
        if (this.rumbleOsc) return;
        this.rumbleOsc = this.ctx.createOscillator();
        this.rumbleOsc.type = 'sawtooth';
        this.rumbleOsc.frequency.value = 65;
        
        this.rumbleFilter = this.ctx.createBiquadFilter();
        this.rumbleFilter.type = 'lowpass';
        this.rumbleFilter.frequency.value = 75; 
        
        this.rumbleGain = this.ctx.createGain();
        this.rumbleGain.gain.value = 0.02; 
        
        this.rumbleOsc.connect(this.rumbleFilter);
        this.rumbleFilter.connect(this.rumbleGain);
        this.rumbleGain.connect(this.masterGain);
        
        this.rumbleOsc.start();
    }

    stopTrafficRumble() {
        if (this.rumbleOsc) {
            this.rumbleOsc.stop();
            this.rumbleOsc = null;
            this.rumbleFilter = null;
            this.rumbleGain = null;
        }
    }
}

export const audio = new AudioEngine();
