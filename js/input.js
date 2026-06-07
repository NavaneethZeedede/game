import { MobileControls } from './mobile.js';

export class InputManager {
    constructor() {
        this.keys = {
            forward: false,
            backward: false,
            left: false,
            right: false,
            sprint: false,
            space: false,
            interact: false
        };
        
        this.mouse = {
            leftDown: false,
            rightDown: false,
            movementX: 0,
            movementY: 0
        };

        this.mobile = new MobileControls(this);
        this.init();
    }

    init() {
        window.addEventListener('keydown', (e) => this.onKeyDown(e), false);
        window.addEventListener('keyup', (e) => this.onKeyUp(e), false);
        window.addEventListener('blur', () => {
            for (let k in this.keys) {
                this.keys[k] = false;
            }
        }, false);
        
        window.addEventListener('mousedown', (e) => this.onMouseDown(e), false);
        window.addEventListener('mouseup', (e) => this.onMouseUp(e), false);
        
        // Only track mouse movement when pointer is locked (game is active)
        window.addEventListener('mousemove', (e) => {
            if (document.pointerLockElement === document.body) {
                this.mouse.movementX = e.movementX || 0;
                this.mouse.movementY = e.movementY || 0;
            }
        }, false);

        // Click anywhere to lock pointer (except when clicking buttons/menus)
        window.addEventListener('click', (e) => {
            if (e.target.tagName === 'BUTTON' || e.target.closest('.screen:not(#hud)')) {
                return;
            }
            if (document.pointerLockElement !== document.body && !document.getElementById('hud').classList.contains('hidden')) {
                if (!this.mobile.active) {
                    try {
                        console.log('[InputManager] Requesting pointer lock');
                        const promise = document.body.requestPointerLock();
                        if (promise && promise.catch) {
                            promise.catch(() => {});
                        }
                    } catch (err) {}
                }
            }
        });
    }

    onKeyDown(event) {
        const code = event.code;
        const key = event.key ? event.key.toLowerCase() : '';

        if (code === 'KeyW' || code === 'ArrowUp' || key === 'w' || key === 'arrowup') {
            this.keys.forward = true;
        }
        if (code === 'KeyA' || code === 'ArrowLeft' || key === 'a' || key === 'arrowleft') {
            this.keys.left = true;
        }
        if (code === 'KeyS' || code === 'ArrowDown' || key === 's' || key === 'arrowdown') {
            this.keys.backward = true;
        }
        if (code === 'KeyD' || code === 'ArrowRight' || key === 'd' || key === 'arrowright') {
            this.keys.right = true;
        }
        if (code === 'ShiftLeft' || code === 'ShiftRight' || key === 'shift') {
            this.keys.sprint = true;
        }
        if (code === 'Space' || key === ' ' || key === 'spacebar') {
            this.keys.space = true;
        }
        if (code === 'KeyE' || key === 'e') {
            this.keys.interact = true;
        }
    }

    onKeyUp(event) {
        const code = event.code;
        const key = event.key ? event.key.toLowerCase() : '';

        if (code === 'KeyW' || code === 'ArrowUp' || key === 'w' || key === 'arrowup') {
            this.keys.forward = false;
        }
        if (code === 'KeyA' || code === 'ArrowLeft' || key === 'a' || key === 'arrowleft') {
            this.keys.left = false;
        }
        if (code === 'KeyS' || code === 'ArrowDown' || key === 's' || key === 'arrowdown') {
            this.keys.backward = false;
        }
        if (code === 'KeyD' || code === 'ArrowRight' || key === 'd' || key === 'arrowright') {
            this.keys.right = false;
        }
        if (code === 'ShiftLeft' || code === 'ShiftRight' || key === 'shift') {
            this.keys.sprint = false;
        }
        if (code === 'Space' || key === ' ' || key === 'spacebar') {
            this.keys.space = false;
        }
        if (code === 'KeyE' || key === 'e') {
            this.keys.interact = false;
        }
    }

    onMouseDown(event) {
        if (event.button === 0) this.mouse.leftDown = true;
        if (event.button === 2) this.mouse.rightDown = true;
    }

    onMouseUp(event) {
        if (event.button === 0) this.mouse.leftDown = false;
        if (event.button === 2) this.mouse.rightDown = false;
    }
    
    consumeMouseMovement() {
        const mx = this.mouse.movementX;
        const my = this.mouse.movementY;
        this.mouse.movementX = 0;
        this.mouse.movementY = 0;
        return { x: mx, y: my };
    }
}
