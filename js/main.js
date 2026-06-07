import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import { InputManager } from './input.js';
import { Player, Vehicle, Pedestrian, Particle, Enemy, Drone } from './entities.js';
import { MissionManager, MISSION_DATA } from './missions.js';
import { ui } from './ui.js';
import { audio } from './audio.js';

class Game {
    constructor() {
        this.container = document.getElementById('game-container');
        this.minimapContainer = document.getElementById('minimap-container');
        
        // Minimap Markers List initialization
        this.minimapMarkersList = [];
        
        // Minimap Player Arrow
        this.minimapPlayer = document.createElement('div');
        this.minimapPlayer.classList.add('minimap-player');
        this.minimapContainer.appendChild(this.minimapPlayer);
        
        this.scene = new THREE.Scene();
        
        // Clear Daytime Sky
        this.scene.background = new THREE.Color(0x87CEEB);
        this.scene.fog = new THREE.FogExp2(0x87CEEB, 0.002); 

        // Main Camera
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
        
        // Minimap Camera (Orthographic)
        const aspect = 1; // square
        const mapSize = 80;
        this.minimapCamera = new THREE.OrthographicCamera(-mapSize*aspect, mapSize*aspect, mapSize, -mapSize, 1, 1000);
        this.minimapCamera.position.set(0, 200, 0);
        this.minimapCamera.lookAt(0, 0, 0);

        // Main Renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.5;
        this.container.appendChild(this.renderer.domElement);

        // Minimap Renderer
        this.minimapRenderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
        this.minimapRenderer.setSize(200, 200);
        this.minimapContainer.appendChild(this.minimapRenderer.domElement);

        // Post-Processing (Bloom)
        this.composer = new EffectComposer(this.renderer);
        this.renderPass = new RenderPass(this.scene, this.camera);
        this.composer.addPass(this.renderPass);

        // Half resolution bloom for performance optimization
        this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 1.5, 0.4, 0.85);
        this.bloomPass.threshold = 0.8; // Higher threshold so daytime doesn't bloom
        this.bloomPass.strength = 1.0; 
        this.bloomPass.radius = 0.5;
        this.composer.addPass(this.bloomPass);

        this.input = new InputManager();
        this.missionManager = new MissionManager();
        
        this.clock = new THREE.Clock();
        this.currentTime = 0;
        this.currentWeather = 'sunset'; // 'sunset', 'rain', 'fog'
        this.weatherTimer = 0;
        this.weatherDuration = 80; // 80s per weather type
        this.isRunning = false;
        
        this.ambientVehicles = [];
        this.vehicles = [];
        this.enemies = [];
        this.colliders = [];
        this.pedestrians = [];
        this.particlesList = [];
        this.oceanMeshes = [];
        this.streetLamps = [];
        this.streetLampPositions = [];
        this.streetLightPool = [];
        this.trafficLights = [];
        this.interiors = [];
        this.interactiveDoors = [];
        
        // Operation GTA state
        this.wantedLevel = 0;
        this.money = parseInt(localStorage.getItem('operation_sunshine_money')) || 0;
        this.policeSpawnTimer = 0;
        this.wantedDecayTimer = 0;
        this.wantedStarsList = [];
        this.cheatBuffer = '';
        this.sideJobActive = false;
        
        // Property Purchasing System Database
        this.properties = [
            {
                id: 'player_home',
                name: 'Player Home Mansion',
                price: 0,
                x: 720,
                z: -160,
                owned: true,
                isHome: true
            },
            {
                id: 'downtown_penthouse',
                name: 'Downtown Penthouse',
                price: 5000,
                x: 142,
                z: 18,
                owned: false,
                isHome: false
            },
            {
                id: 'oceanfront_estate',
                name: 'Oceanfront Estate',
                price: 12000,
                x: 720,
                z: 320,
                owned: false,
                isHome: false
            },
            {
                id: 'airport_villa',
                name: 'Airport Luxury Villa',
                price: 20000,
                x: -720,
                z: -160,
                owned: false,
                isHome: false
            }
        ];
        
        this.wardrobes = [
            { id: 'player_home', x: 728, z: -164 },
            { id: 'downtown_penthouse', x: 148, z: 14 },
            { id: 'oceanfront_estate', x: 728, z: 324 },
            { id: 'airport_villa', x: -728, z: -164 }
        ];
        
        this.properties.forEach(p => {
            if (p.id !== 'player_home') {
                const owned = localStorage.getItem('property_' + p.id) === 'true';
                p.owned = owned;
            }
        });
        
        this.setupLighting();
        this.setupBaseEnvironment();
        this.spawnSunshineCrystals();
        this.setupSkyways();
        
        window.addEventListener('resize', () => this.onWindowResize(), false);
        
        // Keyboard cheats listener
        window.addEventListener('keypress', (e) => {
            this.cheatBuffer += e.key.toLowerCase();
            if (this.cheatBuffer.length > 20) {
                this.cheatBuffer = this.cheatBuffer.substring(this.cheatBuffer.length - 20);
            }
            if (this.cheatBuffer.endsWith('leavealone')) {
                this.wantedLevel = 0;
                this.updateHUD();
                this.cheatBuffer = '';
                console.log("[Cheat] Wanted level cleared!");
                audio.playImpactSound();
            }
            if (this.cheatBuffer.endsWith('gunsguns')) {
                if (this.player) {
                    this.player.health = 100;
                    this.player.shootCooldown = 0.05; // rapid fire!
                    ui.updateHealth(100, 100);
                }
                this.money += 5000;
                this.updateHUD();
                this.cheatBuffer = '';
                console.log("[Cheat] Guns upgraded, health restored, +$5000!");
                audio.playImpactSound();
            }
        }, false);

        // Click minimap to open fullscreen map
        if (this.minimapContainer) {
            this.minimapContainer.style.cursor = 'pointer';
            this.minimapContainer.addEventListener('click', () => {
                this.toggleFullscreenMap();
            });
        }
        
        // Click map modal to close
        const mapModal = document.getElementById('map-modal');
        if (mapModal) {
            mapModal.addEventListener('click', () => {
                this.toggleFullscreenMap();
            });
        }

        // Keydown listener for map, side jobs, and customization
        window.addEventListener('keydown', (e) => {
            const key = e.key.toLowerCase();
            
            // Toggle Map Modal
            if (key === 'm') {
                this.toggleFullscreenMap();
            }
            
            // Customization Wardrobe Trigger
            if (!this.drivingState && key === 'c') {
                const nearWard = this.isNearWardrobe();
                if (nearWard) {
                    this.openCustomizationMenu();
                }
            }

            if (this.drivingState && this.playerVehicle) {
                if (key === 't' && this.playerVehicle.type === 'taxi') {
                    this.startSideJob('taxi');
                }
                if (key === 'k' && this.playerVehicle.type === 'police') {
                    this.startSideJob('vigilante');
                }
                if (key === 'h' && this.playerVehicle.type === 'ambulance') {
                    this.startSideJob('paramedic');
                }
            }
        }, false);
        
        ui.bindEvents(this);

        // Graphics Quality settings logic
        this.graphicsQuality = localStorage.getItem('operation_sunshine_graphics') || 'high';
        const graphicsBtn = document.getElementById('graphics-btn');
        if (graphicsBtn) {
            graphicsBtn.textContent = `GRAPHICS: ${this.graphicsQuality.toUpperCase()}`;
            graphicsBtn.addEventListener('click', () => {
                graphicsBtn.blur();
                this.graphicsQuality = this.graphicsQuality === 'high' ? 'low' : 'high';
                graphicsBtn.textContent = `GRAPHICS: ${this.graphicsQuality.toUpperCase()}`;
                localStorage.setItem('operation_sunshine_graphics', this.graphicsQuality);
                this.applyGraphicsQuality();
            });
        }

        // Start Loading Sequence
        this.startLoadingSequence();
    }

    startLoadingSequence() {
        const progressFill = document.getElementById('progress-fill');
        const loadingStatus = document.getElementById('loading-status');
        const loadingScreen = document.getElementById('loading-screen');
        const mainMenu = document.getElementById('main-menu');
        
        let progress = 0;
        const statusMessages = [
            { threshold: 20, message: "CALIBRATING NEON SHADERS..." },
            { threshold: 45, message: "SPAWNING TRAFFIC LIGHTS..." },
            { threshold: 70, message: "GENERATING CITY GRID..." },
            { threshold: 90, message: "SYNCHRONIZING DAY/NIGHT CYCLES..." },
            { threshold: 100, message: "READY TO ROLL!" }
        ];

        const interval = setInterval(() => {
            progress += Math.floor(Math.random() * 5) + 2; // Increments by 2-6%
            if (progress >= 100) {
                progress = 100;
                clearInterval(interval);
                
                // Hide loading screen and show main menu
                setTimeout(() => {
                    if (loadingScreen) {
                        loadingScreen.classList.remove('active');
                        loadingScreen.classList.add('hidden');
                    }
                    if (mainMenu) {
                        mainMenu.classList.remove('hidden');
                        mainMenu.classList.add('active');
                    }
                }, 500); // Small delay for smooth transition
            }
            
            if (progressFill) {
                progressFill.style.width = `${progress}%`;
            }
            
            if (loadingStatus) {
                const currentMsg = statusMessages.find(m => progress <= m.threshold);
                if (currentMsg) {
                    loadingStatus.textContent = currentMsg.message;
                }
            }
        }, 80);
    }

    applyGraphicsQuality() {
        const isHigh = this.graphicsQuality === 'high';
        
        // Toggle shadows
        this.renderer.shadowMap.enabled = isHigh;
        if (this.dirLight) {
            this.dirLight.castShadow = isHigh;
        }
        
        // Toggle shadows on active player headlights
        const allVehs = [...this.vehicles, ...this.ambientVehicles];
        allVehs.forEach(v => {
            if (v.leftHeadlight) v.leftHeadlight.castShadow = isHigh;
            if (v.rightHeadlight) v.rightHeadlight.castShadow = isHigh;
            if (v.headlight) v.headlight.castShadow = isHigh;
        });

        // Toggle bloom pass
        if (this.bloomPass) {
            this.bloomPass.enabled = isHigh;
        }
        if (!isHigh && this.activeRipples) {
            this.activeRipples.forEach(rip => {
                rip.mesh.visible = false;
                rip.life = 0;
            });
            this.activeRipples = [];
        }
        console.log(`[Graphics] Applied quality settings: ${this.graphicsQuality}`);
    }

    isPositionInOcean(pos) {
        // Grid calculations mapping world coordinates back to 20x20 district blocks
        const totalSize = 80;
        const x = Math.floor((pos.x + totalSize/2) / totalSize);
        const z = Math.floor((pos.z + totalSize/2) / totalSize);
        
        // Treat out of bounds as ocean
        if (x < -16 || x > 15 || z < -16 || z > 8) {
            return true;
        }
        
        // Ocean logic matches setupBaseEnvironment:
        const isOcean = z > 8 || (x === 8 && z <= 8);
        return isOcean;
    }


    setupLighting() {
        this.ambientLight = new THREE.AmbientLight(0xffffff, 3.0); // Brighter ambient
        this.scene.add(this.ambientLight);

        this.dirLight = new THREE.DirectionalLight(0xfffae6, 5.0); // Brighter sunlight
        this.dirLight.position.set(-100, 100, -50);
        this.dirLight.castShadow = true;
        
        this.dirLight.shadow.mapSize.width = 4096;
        this.dirLight.shadow.mapSize.height = 4096;
        this.dirLight.shadow.bias = -0.0005;
        this.dirLight.shadow.camera.near = 0.5;
        this.dirLight.shadow.camera.far = 500;
        
        const d = 200;
        this.dirLight.shadow.camera.left = -d;
        this.dirLight.shadow.camera.right = d;
        this.dirLight.shadow.camera.top = d;
        this.dirLight.shadow.camera.bottom = -d;

        this.scene.add(this.dirLight);

        // Sun Mesh (glowing sphere)
        this.sunMesh = new THREE.Mesh(
            new THREE.SphereGeometry(12, 16, 16),
            new THREE.MeshBasicMaterial({ color: 0xfffae6 })
        );
        this.scene.add(this.sunMesh);

        // Moon Mesh (pale blue-white sphere)
        this.moonMesh = new THREE.Mesh(
            new THREE.SphereGeometry(8, 16, 16),
            new THREE.MeshBasicMaterial({ color: 0xe6f0ff })
        );
        this.scene.add(this.moonMesh);

        // Create Procedural Sky Dome
        const skyGeo = new THREE.SphereGeometry(850, 32, 15);
        this.skyUniforms = {
            topColor: { value: new THREE.Color(0x1a2a6c) },
            bottomColor: { value: new THREE.Color(0xff7e5f) },
            time: { value: 0 },
            cloudDensity: { value: 0.35 },
            starsVisibility: { value: 0 }
        };
        const skyMat = new THREE.ShaderMaterial({
            vertexShader: `
                varying vec3 vWorldPosition;
                void main() {
                    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
                    vWorldPosition = worldPosition.xyz;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                varying vec3 vWorldPosition;
                uniform vec3 topColor;
                uniform vec3 bottomColor;
                uniform float time;
                uniform float cloudDensity;
                uniform float starsVisibility;

                float hash(vec2 p) {
                    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
                }
                float noise(vec2 p) {
                    vec2 i = floor(p);
                    vec2 f = fract(p);
                    vec2 u = f*f*(3.0-2.0*f);
                    return mix(mix(hash(i + vec2(0.0,0.0)), hash(i + vec2(1.0,0.0)), u.x),
                               mix(hash(i + vec2(0.0,1.0)), hash(i + vec2(1.0,1.0)), u.x), u.y);
                }
                float fbm(vec2 p) {
                    float v = 0.0;
                    float a = 0.5;
                    vec2 shift = vec2(100.0);
                    mat2 rot = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
                    for (int i = 0; i < 4; ++i) {
                        v += a * noise(p);
                        p = rot * p * 2.0 + shift;
                        a *= 0.5;
                    }
                    return v;
                }

                void main() {
                    vec3 dir = normalize(vWorldPosition);
                    float h = dir.y;
                    float skyT = clamp(h * 0.95 + 0.05, 0.0, 1.0);
                    vec3 skyColor = mix(bottomColor, topColor, skyT);
                    
                    if (starsVisibility > 0.0 && dir.y > 0.0) {
                        float starNoise = hash(dir.xz * 1234.5);
                        if (starNoise > 0.993) {
                            float intensity = pow(hash(dir.xz * 5678.9), 10.0) * starsVisibility;
                            skyColor += vec3(intensity * (0.8 + 0.2 * sin(time * 3.0 + starNoise * 10.0)));
                        }
                    }

                    if (dir.y > 0.0) {
                        vec2 cloudUV = dir.xz / (dir.y + 0.1);
                        cloudUV += vec2(time * 0.008, time * 0.005);
                        float cloudNoise = fbm(cloudUV * 1.5);
                        float horizonMask = smoothstep(0.0, 0.25, dir.y);
                        float cloudVal = smoothstep(1.0 - cloudDensity, 1.0, cloudNoise) * horizonMask;
                        vec3 cloudColor = mix(vec3(1.0), vec3(0.08, 0.15, 0.28), starsVisibility);
                        skyColor = mix(skyColor, cloudColor, cloudVal * 0.65);
                    }

                    gl_FragColor = vec4(skyColor, 1.0);
                }
            `,
            uniforms: this.skyUniforms,
            side: THREE.BackSide
        });
        this.skyDome = new THREE.Mesh(skyGeo, skyMat);
        this.scene.add(this.skyDome);

        // PointLight pool for streetlights (increased to 12)
        this.streetLightPool = [];
        for (let i = 0; i < 12; i++) {
            const pl = new THREE.PointLight(0xfffae6, 0.0, 65, 1.2);
            this.scene.add(pl);
            this.streetLightPool.push(pl);
        }
    }

    updateRain(delta) {
        if (!this.rainParticlesGroup) {
            // Initialize rain particle system
            this.rainParticlesGroup = new THREE.Group();
            const rainGeo = new THREE.BufferGeometry();
            const rainCount = this.graphicsQuality === 'high' ? 1200 : 400;
            const positions = new Float32Array(rainCount * 3);
            this.rainVelocities = [];
            
            const playerPos = this.player.mesh.position;
            
            for (let i = 0; i < rainCount; i++) {
                // Random position in a 120x120x50 box around player
                positions[i*3] = playerPos.x + (Math.random() - 0.5) * 120;
                positions[i*3+1] = Math.random() * 50;
                positions[i*3+2] = playerPos.z + (Math.random() - 0.5) * 120;
                
                this.rainVelocities.push(25 + Math.random() * 20); // falling speed
            }
            
            rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            
            const rainMat = new THREE.PointsMaterial({
                color: 0x00fffc,
                size: 0.15,
                transparent: true,
                opacity: 0.7
            });
            
            this.rainPoints = new THREE.Points(rainGeo, rainMat);
            this.rainParticlesGroup.add(this.rainPoints);
            this.scene.add(this.rainParticlesGroup);
        }
        
        // Update rain positions
        const playerPos = this.player.mesh.position;
        const posAttr = this.rainPoints.geometry.attributes.position;
        const positions = posAttr.array;
        
        for (let i = 0; i < positions.length / 3; i++) {
            positions[i*3+1] -= this.rainVelocities[i] * delta; // fall down
            
            // If hit ground (or below y = 0)
            if (positions[i*3+1] < 0) {
                // Reset to top with a random position near the player
                positions[i*3] = playerPos.x + (Math.random() - 0.5) * 120;
                positions[i*3+1] = 50;
                positions[i*3+2] = playerPos.z + (Math.random() - 0.5) * 120;
                
                // Spawn ripple splash on the ground sometimes
                if (Math.random() > 0.96) {
                    this.spawnRainRipple(positions[i*3], positions[i*3+2]);
                }
            }
        }
        
        posAttr.needsUpdate = true;
    }
    
    spawnRainRipple(x, z) {
        if (this.graphicsQuality !== 'high') return;
        if (this.isPositionInOcean(new THREE.Vector3(x, 0, z))) return;
        
        if (!this.ripplePool) {
            this.ripplePool = [];
            this.activeRipples = [];
            
            const ripGeo = new THREE.RingGeometry(0.1, 0.4, 8);
            ripGeo.rotateX(-Math.PI / 2); // lie flat on floor
            const ripMat = new THREE.MeshBasicMaterial({ color: 0x00fffc, transparent: true, opacity: 0.7, side: THREE.DoubleSide });
            
            for (let i = 0; i < 50; i++) {
                const mesh = new THREE.Mesh(ripGeo, ripMat.clone());
                mesh.position.y = 0.08; // slightly above road
                mesh.visible = false;
                this.scene.add(mesh);
                this.ripplePool.push({ mesh, life: 0 });
            }
        }
        
        // Find inactive ripple
        const rip = this.ripplePool.find(r => !r.mesh.visible);
        if (rip) {
            rip.mesh.position.set(x, 0.08, z);
            rip.mesh.scale.set(0.1, 0.1, 0.1);
            rip.mesh.visible = true;
            rip.mesh.material.opacity = 0.7;
            rip.life = 0.4; // 0.4 seconds life
            this.activeRipples.push(rip);
        }
    }
    
    updateRipples(delta) {
        if (!this.activeRipples) return;
        
        for (let i = this.activeRipples.length - 1; i >= 0; i--) {
            const rip = this.activeRipples[i];
            rip.life -= delta;
            if (rip.life <= 0) {
                rip.mesh.visible = false;
                this.activeRipples.splice(i, 1);
            } else {
                // scale up
                const scale = 1.0 + (0.4 - rip.life) * 4.0;
                rip.mesh.scale.set(scale, scale, scale);
                // fade out
                rip.mesh.material.opacity = (rip.life / 0.4) * 0.7;
            }
        }
    }

    applyWeatherState() {
        // Wet look: lower roughness and increase metalness for rain
        const targetRoughness = this.currentWeather === 'rain' ? 0.08 : 0.6; 
        const targetMetalness = this.currentWeather === 'rain' ? 0.45 : 0.2;
        
        this.scene.traverse(child => {
            if (child.isMesh && child.material && child.name !== 'wheels') {
                if (child.material.roughness !== undefined && !child.userData.customMaterial) {
                    child.material.roughness = targetRoughness;
                    child.material.metalness = targetMetalness;
                }
            }
        });
    }

    spawnSunshineCrystals() {
        this.sunshineCrystals = [];
        this.crystalsCollected = 0;
        
        const crystalGeo = new THREE.OctahedronGeometry(0.8, 0); // double pyramid shape
        const crystalMat = new THREE.MeshStandardMaterial({
            color: 0xffd700,
            metalness: 0.95,
            roughness: 0.1,
            emissive: 0xffaa00,
            emissiveIntensity: 1.8
        });
        
        const fixedPositions = [
            new THREE.Vector3(142, 6.5, 18),        // Downtown Penthouse Safehouse roof
            new THREE.Vector3(720, 6.5, 320),       // Oceanfront Estate Safehouse roof
            new THREE.Vector3(-720, 6.5, -160),     // Airport Luxury Villa Safehouse roof
            new THREE.Vector3(80, 7.5, -80),        // Police Station roof
            new THREE.Vector3(-160, 6.5, -80),      // Weapon Shop roof
            new THREE.Vector3(-80, 6.0, 80),        // Diner roof
            new THREE.Vector3(1200, 6.5, 160),      // East Clinic roof
            new THREE.Vector3(960, 9.5, -160),      // School roof
            new THREE.Vector3(0, 9.5, 170),         // Hospital base roof ledge
            new THREE.Vector3(0, 25.5, 160),        // Hospital helipad roof
            new THREE.Vector3(80, 13.5, 160),       // Shopping Mall roof
            new THREE.Vector3(80, 1.5, 0),          // City alleyway shortcut 1
            new THREE.Vector3(-80, 1.5, -80),       // City alleyway shortcut 2
            new THREE.Vector3(640, 9.5, 40),        // Red bridge top arch
            new THREE.Vector3(-1200, 1.5, -200)     // Airport runway end hidden spot
        ];
        
        fixedPositions.forEach(pos => {
            const crystal = new THREE.Mesh(crystalGeo, crystalMat);
            crystal.position.copy(pos);
            crystal.castShadow = true;
            
            const pointLight = new THREE.PointLight(0xffaa00, 1.0, 10, 1.5);
            pointLight.position.set(0, -1.0, 0);
            crystal.add(pointLight);
            
            this.scene.add(crystal);
            this.sunshineCrystals.push(crystal);
        });
        console.log(`[Crystals] Spawned ${this.sunshineCrystals.length} Sunshine Crystals.`);
    }

    setupSkyways() {
        this.skywayVehicles = [];
        
        const skyCarGeo = new THREE.BoxGeometry(2, 0.4, 4);
        const skyCarMat = new THREE.MeshStandardMaterial({
            color: 0x00fffc,
            metalness: 0.95,
            roughness: 0.1,
            emissive: 0x002233
        });
        
        const routes = [
            { start: new THREE.Vector3(-400, 55, -200), end: new THREE.Vector3(400, 55, -200), dir: new THREE.Vector3(1, 0, 0) },
            { start: new THREE.Vector3(200, 60, -400), end: new THREE.Vector3(200, 60, 400), dir: new THREE.Vector3(0, 0, 1) },
            { start: new THREE.Vector3(400, 50, 200), end: new THREE.Vector3(-400, 50, 200), dir: new THREE.Vector3(-1, 0, 0) },
            { start: new THREE.Vector3(-200, 65, 400), end: new THREE.Vector3(-200, 65, -400), dir: new THREE.Vector3(0, 0, -1) }
        ];
        
        routes.forEach((route, idx) => {
            const mesh = new THREE.Group();
            const body = new THREE.Mesh(skyCarGeo, skyCarMat);
            body.castShadow = false;
            mesh.add(body);
            
            const exMat = new THREE.MeshBasicMaterial({ color: idx % 2 === 0 ? 0x00fffc : 0xfc00ff });
            const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.4, 8), exMat);
            exhaust.rotateX(Math.PI / 2);
            exhaust.position.set(0, 0, 2.1);
            mesh.add(exhaust);
            
            mesh.position.copy(route.start);
            mesh.lookAt(route.end);
            this.scene.add(mesh);
            
            this.skywayVehicles.push({
                mesh,
                start: route.start,
                end: route.end,
                dir: route.dir,
                speed: 35 + Math.random() * 15,
                exhaustColor: idx % 2 === 0 ? 0x00fffc : 0xfc00ff
            });
        });
    }
    
    updateSkyways(delta) {
        if (!this.skywayVehicles) return;
        
        this.skywayVehicles.forEach(sv => {
            sv.mesh.position.add(sv.dir.clone().multiplyScalar(sv.speed * delta));
            
            const dist = sv.mesh.position.distanceTo(sv.end);
            if (dist < 10) {
                sv.mesh.position.copy(sv.start);
            }
            
            if (Math.random() > 0.6) {
                const trailPos = sv.mesh.position.clone().add(sv.dir.clone().multiplyScalar(-2.1));
                const spark = new Particle(this.scene, trailPos, sv.exhaustColor, 3, 2);
                this.particlesList.push(spark);
            }
        });
    }

    createWaterTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        
        // Draw diagonal waves pattern
        const gradient = ctx.createLinearGradient(0, 0, 256, 256);
        gradient.addColorStop(0, '#002288');
        gradient.addColorStop(0.5, '#0044aa');
        gradient.addColorStop(1, '#002288');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 256, 256);
        
        ctx.strokeStyle = 'rgba(0, 255, 252, 0.15)';
        ctx.lineWidth = 3;
        for (let i = -256; i < 512; i += 32) {
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.lineTo(i + 256, 256);
            ctx.stroke();
        }
        
        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(8, 8);
        return texture;
    }

    createRoadTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        
        // Asphalt background
        ctx.fillStyle = '#222222';
        ctx.fillRect(0, 0, 512, 512);
        
        // Noise for asphalt texture
        for(let i=0; i<10000; i++) {
            ctx.fillStyle = Math.random() > 0.5 ? '#1a1a1a' : '#2a2a2a';
            ctx.fillRect(Math.random()*512, Math.random()*512, 2, 2);
        }
        
        // Yellow double lines in center
        ctx.fillStyle = '#ffcc00';
        for(let y=0; y<512; y+=40) {
            ctx.fillRect(250, y, 4, 20);
            ctx.fillRect(258, y, 4, 20);
        }
        
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1, 10); // Repeat along length
        return tex;
    }

    createBuildingTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        
        // Concrete background
        ctx.fillStyle = '#555555';
        ctx.fillRect(0, 0, 512, 512);
        
        // Windows
        const cols = 8;
        const rows = 12;
        const padding = 10;
        const w = (512 - padding*(cols+1)) / cols;
        const h = (512 - padding*(rows+1)) / rows;
        
        for(let c=0; c<cols; c++) {
            for(let r=0; r<rows; r++) {
                const x = padding + c*(w+padding);
                const y = padding + r*(h+padding);
                
                // Randomly some windows are lit (light blue), most are dark
                if (Math.random() > 0.7) {
                    ctx.fillStyle = '#aaddff';
                } else {
                    ctx.fillStyle = '#112233';
                }
                ctx.fillRect(x, y, w, h);
            }
        }
        
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        return tex;
    }

    setupBaseEnvironment() {
        this.baseColliders = [];
        
        // Floor
        const floorGeo = new THREE.PlaneGeometry(3000, 3000);
        const floorMat = new THREE.MeshStandardMaterial({ 
            color: 0x111111,
            roughness: 0.9,
            metalness: 0.1
        });
        this.floor = new THREE.Mesh(floorGeo, floorMat);
        this.floor.rotation.x = -Math.PI / 2;
        this.floor.receiveShadow = true;
        this.scene.add(this.floor);
        
        // City Grid Generation
        const blockSize = 60;
        const roadWidth = 20;
        const totalSize = blockSize + roadWidth;
        const gridSize = 20; // 20x20 blocks -> optimized map size
        
        const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
        const unitBox = buildingGeo;
        const unitCone4 = new THREE.ConeGeometry(1, 1, 4);
        const unitCone5 = new THREE.ConeGeometry(1, 1, 5);
        const unitCone6 = new THREE.ConeGeometry(1, 1, 6);
        const unitCone8 = new THREE.ConeGeometry(1, 1, 8);
        const unitCylinder8 = new THREE.CylinderGeometry(1, 1, 1, 8);
        const unitSphere8 = new THREE.SphereGeometry(1, 8, 8);
        const unitCylinder16 = new THREE.CylinderGeometry(1, 1, 1, 16);
        const unitDomeGeo = new THREE.SphereGeometry(1, 16, 12, 0, Math.PI*2, 0, Math.PI/2);
        
        const unitCylinder6Tapered = new THREE.CylinderGeometry(1, 1.05, 1, 6);
        const unitCylinder8Tapered = new THREE.CylinderGeometry(1, 1.05, 1, 8);
        const unitSpireGeo = new THREE.CylinderGeometry(0.08, 0.15, 6, 8);
        
        const trunkGeoVillage = new THREE.CylinderGeometry(0.2, 0.3, 3, 8);
        const trunkGeoCity = new THREE.CylinderGeometry(0.15, 0.25, 2.5, 8);
        const leavesGeoVillage = new THREE.SphereGeometry(1.6, 8, 8);
        const leavesGeoCity = new THREE.SphereGeometry(1.3, 8, 8);
        
        const roadTex = this.createRoadTexture();
        const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.6, metalness: 0.1 });
        
        const bTex = this.createBuildingTexture();
        
        // Dynamic Ocean Texture
        this.waterTex = this.createWaterTexture();
        const waterMat = new THREE.MeshStandardMaterial({ map: this.waterTex, color: 0x0033aa, transparent: true, opacity: 0.85, roughness: 0.15 });
        // Grass Texture
        const grassMat = new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.9 });
        // Sidewalk Texture
        const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.8 });
        // Runway Texture
        const runwayMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 });

        // Common Building Materials
        const hutMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
        const thatchMat = new THREE.MeshStandardMaterial({ color: 0xcd853f, roughness: 0.9 });
        const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 });
        const brickMat = new THREE.MeshStandardMaterial({ color: 0xa0522d, roughness: 0.8 });
        const tileMat = new THREE.MeshStandardMaterial({ color: 0x8b0000, roughness: 0.7 });
        const doorMat = new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.9 });
        const plasterMat = new THREE.MeshStandardMaterial({ color: 0xf5f5dc, roughness: 0.5 });
        const trimMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.3 });
        const pillarMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
        const garageWingMat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.7 });
        const poolBorderMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.8 });
        const poolWaterMat = new THREE.MeshStandardMaterial({ color: 0x00aaff, emissive: 0x004488, transparent: true, opacity: 0.7, roughness: 0.1 });
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
        const leavesMatVillage = new THREE.MeshStandardMaterial({ color: 0x228b22, roughness: 0.9 });
        const leavesMatCity = new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.9 });
        const balMat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.8, roughness: 0.2 });
        const balGlassMat = new THREE.MeshStandardMaterial({ color: 0x00fffc, transparent: true, opacity: 0.4, roughness: 0.1 });

        const oldSceneAdd = this.scene.add;
        const sceneRef = this.scene;
        this.blockGroups = [];

        for (let x = -16; x <= 15; x++) {
            for (let z = -16; z <= 8; z++) {
                
                const blockX = x * totalSize;
                const blockZ = z * totalSize;

                const blockGroup = new THREE.Group();
                blockGroup.userData = { blockX, blockZ };
                oldSceneAdd.call(this.scene, blockGroup);
                this.blockGroups.push(blockGroup);

                // Override scene.add to capture static geometries for this block group
                this.scene.add = function(obj) {
                    if (obj && !obj.userData.dynamic && obj !== blockGroup) {
                        blockGroup.add(obj);
                    } else {
                        oldSceneAdd.call(sceneRef, obj);
                    }
                };
                
                // Districts Logic: x === 8 is a water channel separating City and Village
                let isOcean = z > 8 || (x === 8 && z <= 8);
                let isPark = ((x === 11 && z === 1) || (x === 12 && z === 2) || (x === 13 && z === -2)) && !isOcean;
                let isVillage = (x === 9 || x === 10) && !isOcean && !isPark;
                let isResidential = (x >= 11 && x <= 13) && !isOcean && !isPark;
                let isCommercial = (x >= 14 && x <= 15) && !isOcean && !isPark;
                let isAirport = x < -8 && !isOcean;
                let isCity = !isOcean && !isVillage && !isResidential && !isCommercial && !isAirport && !isPark;


                if (isOcean) {
                    if (x === 8 && z === 0) {
                        // 3D Truss Bridge spanning the ocean channel
                        const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(totalSize, 0.4, roadWidth), roadMat);
                        bridgeDeck.position.set(blockX, 0.3, blockZ + blockSize/2 + roadWidth/2);
                        bridgeDeck.receiveShadow = true;
                        this.scene.add(bridgeDeck);
                        
                        const pierMat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.6 });
                        const pier1 = new THREE.Mesh(new THREE.BoxGeometry(6, 4, roadWidth + 2), pierMat);
                        pier1.position.set(blockX - 20, -1.0, blockZ + blockSize/2 + roadWidth/2);
                        this.scene.add(pier1);
                        const pier2 = pier1.clone();
                        pier2.position.x = blockX + 20;
                        this.scene.add(pier2);
                        
                        const steelMat = new THREE.MeshStandardMaterial({ color: 0xaa2222, metalness: 0.9, roughness: 0.1 });
                        const neonGoldMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 }); // glowing gold
                        
                        const sideOffsets = [-(roadWidth/2 - 0.2), (roadWidth/2 - 0.2)];
                        sideOffsets.forEach(sz => {
                            const bBeam = new THREE.Mesh(new THREE.BoxGeometry(totalSize, 0.3, 0.3), steelMat);
                            bBeam.position.set(blockX, 0.6, blockZ + blockSize/2 + roadWidth/2 + sz);
                            this.scene.add(bBeam);
                            
                            const tBeam = new THREE.Mesh(new THREE.BoxGeometry(totalSize, 0.3, 0.3), steelMat);
                            tBeam.position.set(blockX, 7.6, blockZ + blockSize/2 + roadWidth/2 + sz);
                            this.scene.add(tBeam);
                            
                            // Glowing neon gold bridge strip
                            const neonLine = new THREE.Mesh(new THREE.BoxGeometry(totalSize, 0.1, 0.1), neonGoldMat);
                            neonLine.position.set(blockX, 7.8, blockZ + blockSize/2 + roadWidth/2 + sz);
                            this.scene.add(neonLine);
                            
                            const steps = 6;
                            const stepLen = totalSize / steps;
                            for (let i = 0; i <= steps; i++) {
                                const vx = blockX - totalSize/2 + i*stepLen;
                                const vPost = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 7.0, 8), steelMat);
                                vPost.position.set(vx, 4.1, blockZ + blockSize/2 + roadWidth/2 + sz);
                                this.scene.add(vPost);
                                
                                if (i < steps) {
                                    const diag1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, Math.sqrt(stepLen*stepLen + 49), 8), steelMat);
                                    diag1.position.set(vx + stepLen/2, 4.1, blockZ + blockSize/2 + roadWidth/2 + sz);
                                    diag1.rotation.z = Math.atan2(7.0, stepLen);
                                    this.scene.add(diag1);
                                    
                                    const diag2 = diag1.clone();
                                    diag2.rotation.z = -Math.atan2(7.0, stepLen);
                                    this.scene.add(diag2);
                                    
                                    // Add diagonal neon strip
                                    const diagGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, Math.sqrt(stepLen*stepLen + 49), 8), neonGoldMat);
                                    diagGlow.position.set(vx + stepLen/2, 4.1, blockZ + blockSize/2 + roadWidth/2 + sz + 0.1);
                                    diagGlow.rotation.z = Math.atan2(7.0, stepLen);
                                    this.scene.add(diagGlow);
                                }
                            }
                        });
                    }
                    
                    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(totalSize, totalSize), waterMat);
                    ocean.rotation.x = -Math.PI / 2;
                    ocean.position.set(blockX, 0.5, blockZ);
                    this.scene.add(ocean);
                    this.oceanMeshes.push(ocean); // save for wave animation
                    continue; // No buildings/roads in ocean
                }

                // Roads
                const hRoad = new THREE.Mesh(new THREE.PlaneGeometry(totalSize, roadWidth), isAirport ? runwayMat : roadMat);
                hRoad.rotation.x = -Math.PI / 2;
                hRoad.position.set(blockX, 0.1, blockZ + blockSize/2 + roadWidth/2);
                hRoad.receiveShadow = true;
                this.scene.add(hRoad);

                const vRoad = new THREE.Mesh(new THREE.PlaneGeometry(roadWidth, totalSize), isAirport ? runwayMat : roadMat);
                vRoad.rotation.x = -Math.PI / 2;
                vRoad.position.set(blockX + blockSize/2 + roadWidth/2, 0.1, blockZ);
                vRoad.receiveShadow = true;
                this.scene.add(vRoad);
                
                // Add runway dashed lines for airport horizontal runway
                if (isAirport) {
                    const dashes = 8;
                    for (let i = 0; i < dashes; i++) {
                        const dash = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.5), new THREE.MeshBasicMaterial({ color: 0xffffff }));
                        dash.rotation.x = -Math.PI / 2;
                        dash.position.set(blockX - totalSize/2 + (i * totalSize/dashes) + totalSize/dashes/2, 0.12, blockZ + blockSize/2 + roadWidth/2);
                        this.scene.add(dash);
                    }
                    
                    // Add runway blinking lights along the runway edges
                    if (z === 0) {
                        this.runwayLights = this.runwayLights || [];
                        const lightColors = [0x00aaff, 0x39ff14, 0xff073a]; // blue, green, red
                        for (let lx = -totalSize/2; lx <= totalSize/2; lx += 20) {
                            const cIndex = Math.abs(Math.floor(lx / 20)) % 3;
                            const lightMat = new THREE.MeshBasicMaterial({ color: lightColors[cIndex] });
                            
                            const l1 = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), lightMat);
                            l1.position.set(blockX + lx, 0.2, blockZ + blockSize/2);
                            this.scene.add(l1);
                            this.runwayLights.push(l1);
                            
                            const l2 = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), lightMat);
                            l2.position.set(blockX + lx, 0.2, blockZ + blockSize/2 + roadWidth);
                            this.scene.add(l2);
                            this.runwayLights.push(l2);
                        }
                    }
                }
                
                // Grass block for village
                if (isVillage) {
                    const grass = new THREE.Mesh(new THREE.PlaneGeometry(blockSize, blockSize), grassMat);
                    grass.rotation.x = -Math.PI / 2;
                    grass.position.set(blockX, 0.05, blockZ);
                    this.scene.add(grass);
                }

                // Raised sidewalks in City, Village, Residential, and Commercial
                if (isCity || isVillage || isResidential || isCommercial) {
                    const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(blockSize + 1, 0.15, blockSize + 1), sidewalkMat);
                    sidewalk.position.set(blockX, 0.075, blockZ);
                    sidewalk.receiveShadow = true;
                    this.scene.add(sidewalk);
                    
                    if (isCity) {
                        // Neon curbs around sidewalk
                        const curbMat = new THREE.MeshBasicMaterial({ color: 0x00fffc }); // glowing cyber cyan
                        const curb1 = new THREE.Mesh(new THREE.BoxGeometry(blockSize + 1.2, 0.18, 0.2), curbMat);
                        curb1.position.set(blockX, 0.09, blockZ - blockSize/2 - 0.1);
                        this.scene.add(curb1);
                        const curb2 = curb1.clone();
                        curb2.position.z = blockZ + blockSize/2 + 0.1;
                        this.scene.add(curb2);
                        
                        const curb3 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, blockSize + 1.2), curbMat);
                        curb3.position.set(blockX - blockSize/2 - 0.1, 0.09, blockZ);
                        this.scene.add(curb3);
                        const curb4 = curb3.clone();
                        curb4.position.x = blockX + blockSize/2 + 0.1;
                        this.scene.add(curb4);
                    }
                }

                // Street lights at corners (City)
                if (isCity && Math.random() > 0.5) {
                    const poleGeo = new THREE.CylinderGeometry(0.1, 0.1, 7, 8);
                    const poleMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8 });
                    const pole = new THREE.Mesh(poleGeo, poleMat);
                    pole.position.set(blockX - blockSize/2 + 2, 3.5, blockZ - blockSize/2 + 2);
                    this.scene.add(pole);

                    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffcc, emissiveIntensity: 0.0 });
                    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 1.2), lampMat);
                    lamp.position.set(blockX - blockSize/2 + 2, 7, blockZ - blockSize/2 + 2.5);
                    this.scene.add(lamp);
                    this.streetLamps.push(lamp);
                    this.streetLampPositions.push(lamp.position);
                }

                // SPECIAL INTERACTIVE LANDMARKS
                // 1. Safehouses
                if (x === 2 && z === 0) {
                    this.buildSafehouse(blockX - 18, blockZ + 18, "Downtown Penthouse", "penthouse");
                    this.addRampToRoof(blockX - 18, blockZ + 18, 5.2, 'N', 18);
                }
                if (x === 9 && z === 4) {
                    this.buildSafehouse(blockX, blockZ, "Oceanfront Estate", "estate");
                    this.addRampToRoof(blockX, blockZ, 5.2, 'N', 18);
                    continue;
                }
                if (x === -9 && z === -2) {
                    this.buildSafehouse(blockX, blockZ, "Airport Luxury Villa", "villa");
                    this.addRampToRoof(blockX, blockZ, 5.2, 'N', 18);
                    continue;
                }

                // 2. Police Station
                if (x === 1 && z === -1) {
                    this.buildPoliceStation(blockX, blockZ);
                    this.addRampToRoof(blockX, blockZ, 6.0, 'E', 24);
                    continue;
                }
                
                // 3. Weapon Shop
                if (x === -2 && z === -1) {
                    this.buildWeaponShop(blockX, blockZ);
                    this.addRampToRoof(blockX, blockZ, 5.5, 'S', 20);
                    continue;
                }
                
                // 4. Diner (replaces Restaurant at -1, 1)
                if (x === -1 && z === 1) {
                    this.buildDiner(blockX, blockZ);
                    this.addRampToRoof(blockX, blockZ, 5.0, 'W', 20);
                    continue;
                }
                
                // 5. East Clinic
                if (x === 15 && z === 2) {
                    this.buildEastClinic(blockX, blockZ);
                    this.addRampToRoof(blockX, blockZ, 6.0, 'E', 24);
                    continue;
                }
                
                // 6. School
                if (x === 12 && z === -2) {
                    this.buildSchool(blockX, blockZ);
                    this.addRampToRoof(blockX, blockZ, 8.0, 'S', 30);
                    continue;
                }

                // Skip center block buildings for start zone clarity
                if (x === 0 && z === 0) continue;

                // SPECIAL INTERACTIVE LANDMARKS (Placed in City blocks)
                if (isCity) {
                    if (x === 1 && z === 2) {
                        // SHOPPING MALL landmark
                        const wallMat = new THREE.MeshStandardMaterial({ color: 0x444455, roughness: 0.7 });
                        const mallBase = new THREE.Mesh(new THREE.BoxGeometry(45, 12, 45), wallMat);
                        mallBase.position.set(blockX, 6, blockZ);
                        mallBase.castShadow = true;
                        mallBase.receiveShadow = true;
                        this.scene.add(mallBase);
                        this.baseColliders.push(new THREE.Box3().setFromObject(mallBase));
                        
                        // Glass ground floor facade (translucent cyan)
                        const glassMat = new THREE.MeshStandardMaterial({ color: 0x00fffc, emissive: 0x005555, transparent: true, opacity: 0.5, roughness: 0.1 });
                        const facadeF = new THREE.Mesh(new THREE.BoxGeometry(40, 5, 0.2), glassMat);
                        facadeF.position.set(blockX, 2.5, blockZ - 22.6);
                        this.scene.add(facadeF);
                        
                        // Billboards
                        const neonSign1 = new THREE.Mesh(new THREE.BoxGeometry(16, 3, 0.4), new THREE.MeshStandardMaterial({ color: 0xff00ff, emissive: 0xff00ff, emissiveIntensity: 2.0 }));
                        neonSign1.position.set(blockX - 10, 9, blockZ - 22.7);
                        this.scene.add(neonSign1);
                        
                        const neonSign2 = new THREE.Mesh(new THREE.BoxGeometry(14, 3, 0.4), new THREE.MeshStandardMaterial({ color: 0xffff00, emissive: 0xffff00, emissiveIntensity: 2.0 }));
                        neonSign2.position.set(blockX + 10, 9, blockZ - 22.7);
                        this.scene.add(neonSign2);
                        
                        // Interior columns/shops visible inside
                        const columnMat = new THREE.MeshStandardMaterial({ color: 0xcccccc });
                        for (let cx = -15; cx <= 15; cx += 10) {
                            const col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 5, 8), columnMat);
                            col.position.set(blockX + cx, 2.5, blockZ - 18);
                            this.scene.add(col);
                        }
                        
                        continue;
                    }
                    if (x === 0 && z === 2) {
                        // HOSPITAL OVERHAUL WITH FURNISHED INTERIOR & FADING ROOF
                        // Materials
                        const baseMat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.8 }); // Grey concrete
                        const towerMat = new THREE.MeshStandardMaterial({ color: 0xfbfbfb, roughness: 0.4 }); // Sleek white
                        const canopyMat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.5, roughness: 0.2 }); // Dark metallic
                        const pillarMat = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 0.8, roughness: 0.2 }); // Steel
                        const glassMat = new THREE.MeshStandardMaterial({ color: 0x00fffc, emissive: 0x005555, transparent: true, opacity: 0.7, roughness: 0.1 });
                        const redEmissiveMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 3.0 });
                        
                        // 1. Floor
                        const floor = new THREE.Mesh(new THREE.BoxGeometry(30, 0.2, 30), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
                        floor.position.set(blockX, 0.1, blockZ);
                        this.scene.add(floor);
                        
                        // 2. Exterior walls
                        const wL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.0, 30), baseMat);
                        wL.position.set(blockX - 15, 4.0, blockZ);
                        this.scene.add(wL);
                        this.baseColliders.push(new THREE.Box3().setFromObject(wL));

                        const wR = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.0, 30), baseMat);
                        wR.position.set(blockX + 15, 4.0, blockZ);
                        this.scene.add(wR);
                        this.baseColliders.push(new THREE.Box3().setFromObject(wR));

                        const wB = new THREE.Mesh(new THREE.BoxGeometry(30, 8.0, 0.6), baseMat);
                        wB.position.set(blockX, 4.0, blockZ + 15);
                        this.scene.add(wB);
                        this.baseColliders.push(new THREE.Box3().setFromObject(wB));

                        // Front walls
                        const wFL = new THREE.Mesh(new THREE.BoxGeometry(11, 8.0, 0.6), baseMat);
                        wFL.position.set(blockX - 9.5, 4.0, blockZ - 15);
                        this.scene.add(wFL);
                        this.baseColliders.push(new THREE.Box3().setFromObject(wFL));

                        const wFR = new THREE.Mesh(new THREE.BoxGeometry(11, 8.0, 0.6), baseMat);
                        wFR.position.set(blockX + 9.5, 4.0, blockZ - 15);
                        this.scene.add(wFR);
                        this.baseColliders.push(new THREE.Box3().setFromObject(wFR));

                        const wFT = new THREE.Mesh(new THREE.BoxGeometry(8, 3.2, 0.6), baseMat);
                        wFT.position.set(blockX, 6.4, blockZ - 15);
                        this.scene.add(wFT);

                        // 3. Sliding glass doors at entrance
                        this.buildInteractiveDoors(blockX, blockZ - 15, 0);

                        // 4. Roof Group (Fades out when inside)
                        const roofGroup = new THREE.Group();
                        this.scene.add(roofGroup);
                        
                        // Base Roof Ledge
                        const baseRoof = new THREE.Mesh(new THREE.BoxGeometry(30.5, 0.4, 30.5), baseMat);
                        baseRoof.position.set(blockX, 8.2, blockZ);
                        baseRoof.castShadow = true;
                        baseRoof.receiveShadow = true;
                        roofGroup.add(baseRoof);
                        
                        // Main Tower (Solid upper part)
                        const mainTower = new THREE.Mesh(new THREE.BoxGeometry(20, 16, 20), towerMat);
                        mainTower.position.set(blockX, 16, blockZ);
                        mainTower.castShadow = true;
                        mainTower.receiveShadow = true;
                        roofGroup.add(mainTower);
                        this.baseColliders.push(new THREE.Box3().setFromObject(mainTower));
                        
                        // 5. Helipad on Main Tower Roof (y = 24)
                        const helipadBase = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 12), canopyMat);
                        helipadBase.position.set(blockX, 24.1, blockZ);
                        roofGroup.add(helipadBase);
                        
                        // Helipad "H"
                        const hMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
                        const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 4), hMat);
                        h1.position.set(blockX - 1.5, 24.25, blockZ);
                        roofGroup.add(h1);
                        
                        const h2 = h1.clone();
                        h2.position.x = blockX + 1.5;
                        roofGroup.add(h2);
                        
                        const h3 = new THREE.Mesh(new THREE.BoxGeometry(3, 0.1, 0.8), hMat);
                        h3.position.set(blockX, 24.25, blockZ);
                        roofGroup.add(h3);
                        
                        // White circle border around H
                        const circleGeo = new THREE.RingGeometry(4.8, 5.2, 32);
                        circleGeo.rotateX(-Math.PI/2);
                        const circleMesh = new THREE.Mesh(circleGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
                        circleMesh.position.set(blockX, 24.22, blockZ);
                        roofGroup.add(circleMesh);
                        
                        // Red Cross Signs on Main Tower
                        const crossV = new THREE.Mesh(new THREE.BoxGeometry(2, 7, 1.2), redEmissiveMat);
                        crossV.position.set(blockX, 18, blockZ - 10.3);
                        roofGroup.add(crossV);
                        
                        const crossH = new THREE.Mesh(new THREE.BoxGeometry(7, 2, 1.2), redEmissiveMat);
                        crossH.position.set(blockX, 18, blockZ - 10.3);
                        roofGroup.add(crossH);
                        
                        const crossVE = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7, 2), redEmissiveMat);
                        crossVE.position.set(blockX + 10.3, 18, blockZ);
                        roofGroup.add(crossVE);
                        const crossHE = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2, 7), redEmissiveMat);
                        crossHE.position.set(blockX + 10.3, 18, blockZ);
                        roofGroup.add(crossHE);

                        // Glass Window Panes on Main Tower (Front and Back facades)
                        const winGeo = new THREE.BoxGeometry(2, 2, 0.2);
                        for (let row = 0; row < 4; row++) {
                            const wy = 11 + row * 3.5;
                            for (let col = 0; col < 4; col++) {
                                const wx = blockX - 6 + col * 4;
                                // Front windows
                                const fWin = new THREE.Mesh(winGeo, glassMat);
                                fWin.position.set(wx, wy, blockZ - 10.05);
                                roofGroup.add(fWin);
                                // Back windows
                                const bWin = new THREE.Mesh(winGeo, glassMat);
                                bWin.position.set(wx, wy, blockZ + 10.05);
                                roofGroup.add(bWin);
                            }
                        }

                        // Register interior
                        this.interiors.push({ roof: roofGroup, center: new THREE.Vector3(blockX, 4.0, blockZ), size: new THREE.Vector3(30.5, 8.0, 30.5) });

                        // 6. Emergency Canopy & Support Pillars (Ground level exterior)
                        const canopy = new THREE.Mesh(new THREE.BoxGeometry(14, 0.8, 10), canopyMat);
                        canopy.position.set(blockX, 6.4, blockZ - 17);
                        canopy.castShadow = true;
                        this.scene.add(canopy);
                        
                        const pillarGeo = new THREE.CylinderGeometry(0.25, 0.25, 6, 8);
                        const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
                        leftPillar.position.set(blockX - 6, 3, blockZ - 21);
                        leftPillar.castShadow = true;
                        this.scene.add(leftPillar);
                        
                        const rightPillar = leftPillar.clone();
                        rightPillar.position.x = blockX + 6;
                        this.scene.add(rightPillar);

                        // 7. Furnish Hospital Ground Floor Interior
                        // Reception Counter
                        const counter = new THREE.Mesh(new THREE.BoxGeometry(12, 1.2, 1.8), new THREE.MeshStandardMaterial({ color: 0xeeeeee }));
                        counter.position.set(blockX - 4, 0.6, blockZ - 5);
                        this.scene.add(counter);
                        this.baseColliders.push(new THREE.Box3().setFromObject(counter));
                        
                        // Waiting chairs / benches
                        const benchMat = new THREE.MeshStandardMaterial({ color: 0x008080 });
                        for (let bxOffset = -10; bxOffset <= 10; bxOffset += 5) {
                            if (bxOffset === 0) continue;
                            const bench = new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 1), benchMat);
                            bench.position.set(blockX + bxOffset, 0.3, blockZ - 11);
                            this.scene.add(bench);
                            this.baseColliders.push(new THREE.Box3().setFromObject(bench));
                        }
                        
                        // Medical beds
                        const bedMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
                        for (let bxOffset = -9; bxOffset <= 9; bxOffset += 9) {
                            const bed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 3.5), bedMat);
                            bed.position.set(blockX + bxOffset, 0.4, blockZ + 6);
                            this.scene.add(bed);
                            this.baseColliders.push(new THREE.Box3().setFromObject(bed));
                        }

                        // 8. Hospital Healing Zone Triggers
                        this.hospitalPos = new THREE.Vector3(blockX, 0.1, blockZ - 24); // Paramedic parking zone
                        this.hospitalCenter = new THREE.Vector3(blockX, 0.1, blockZ); // Lobby center for interior healing
                        
                        // Ground level ring
                        const ringGeo = new THREE.RingGeometry(4, 4.8, 32);
                        ringGeo.rotateX(-Math.PI/2);
                        const ringMat = new THREE.MeshBasicMaterial({ color: 0x00ffcc, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
                        const ring = new THREE.Mesh(ringGeo, ringMat);
                        ring.position.copy(this.hospitalPos);
                        this.scene.add(ring);

                        // Inside lobby green ring
                        const innerRing = ring.clone();
                        innerRing.position.set(blockX, 0.12, blockZ - 2);
                        this.scene.add(innerRing);

                        // 9. Hospital Rooftop Ramps / Shortcuts
                        // Ramp 1: Ground to base floor roof (ledge)
                        this.addRampToRoof(blockX, blockZ, 8.0, 'E', 30);
                        
                        // Ramp 2: Base roof (ledge) to main tower roof (helipad)
                        this.buildRamp(blockX - 12.5, 8.0, blockZ, 2.0, 22.0, 16.0, 0);

                        continue;
                    }
                    
                    if (x === 2 && z === 0) {
                        // GARAGE OVERHAUL
                        const gGeo = new THREE.BoxGeometry(25, 10, 25);
                        const gMat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.4, roughness: 0.6 });
                        const gMesh = new THREE.Mesh(gGeo, gMat);
                        gMesh.position.set(blockX, 5, blockZ);
                        gMesh.castShadow = true;
                        gMesh.receiveShadow = true;
                        this.scene.add(gMesh);
                        this.baseColliders.push(new THREE.Box3().setFromObject(gMesh));
                        
                        // 4 Structural Columns at the corners
                        const colGeo = new THREE.BoxGeometry(2, 10, 2);
                        const colMat = new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.7 });
                        const offsets = [[-12.5, -12.5], [12.5, -12.5], [-12.5, 12.5], [12.5, 12.5]];
                        offsets.forEach(offset => {
                            const col = new THREE.Mesh(colGeo, colMat);
                            col.position.set(blockX + offset[0], 5, blockZ + offset[1]);
                            col.castShadow = true;
                            this.scene.add(col);
                        });
                        
                        // Roll-up gate backboard
                        const doorMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.8, roughness: 0.3 });
                        const door = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 0.2), doorMat);
                        door.position.set(blockX, 3.5, blockZ - 12.55);
                        this.scene.add(door);
                        
                        // Horizontal corrugated metallic ribs for 3D roll-gate effect
                        const ribMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.9, roughness: 0.2 });
                        for (let ry = 0.5; ry <= 6.5; ry += 0.6) {
                            const rib = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.25, 0.25), ribMat);
                            rib.position.set(blockX, ry, blockZ - 12.65);
                            this.scene.add(rib);
                        }
                        
                        // Custom Neon Sign
                        const sign = new THREE.Mesh(new THREE.BoxGeometry(12, 2, 0.4), new THREE.MeshStandardMaterial({ color: 0x00fffc, emissive: 0x00fffc, emissiveIntensity: 2.0 }));
                        sign.position.set(blockX, 8.5, blockZ - 12.6);
                        this.scene.add(sign);
                        
                        // Neon light strips on the top edges of the garage
                        const neonMat = new THREE.MeshBasicMaterial({ color: 0x00fffc });
                        const neonF = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 24, 8), neonMat);
                        neonF.rotation.z = Math.PI / 2;
                        neonF.position.set(blockX, 10.1, blockZ - 12.6);
                        this.scene.add(neonF);
                        
                        // Glowing Blue Ring Trigger (Garage Repair/Paint Zone)
                        this.garagePos = new THREE.Vector3(blockX, 0.1, blockZ - 16);
                        const ringGeo = new THREE.RingGeometry(4, 4.8, 32);
                        ringGeo.rotateX(-Math.PI/2);
                        const ringMat = new THREE.MeshBasicMaterial({ color: 0x00fffc, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
                        const ring = new THREE.Mesh(ringGeo, ringMat);
                        ring.position.copy(this.garagePos);
                        this.scene.add(ring);
                        continue;
                    }
                    
                    if (x === -1 && z === 1) {
                        // RESTAURANT (Burger Joint)
                        const rGeo = new THREE.BoxGeometry(20, 8, 20);
                        const rMat = new THREE.MeshStandardMaterial({ color: 0xdd4422, roughness: 0.6 });
                        const rMesh = new THREE.Mesh(rGeo, rMat);
                        rMesh.position.set(blockX, 4, blockZ);
                        rMesh.castShadow = true;
                        rMesh.receiveShadow = true;
                        this.scene.add(rMesh);
                        this.baseColliders.push(new THREE.Box3().setFromObject(rMesh));
                        
                        // Sign (Emissive box burger shape)
                        const bun1 = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 0.5, 12), new THREE.MeshStandardMaterial({ color: 0xffaa00, emissive: 0xffaa00 }));
                        bun1.position.set(blockX, 9.5, blockZ);
                        this.scene.add(bun1);
                        const patty = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0x442211 }));
                        patty.position.set(blockX, 9.1, blockZ);
                        this.scene.add(patty);
                        
                        // Glowing Yellow Ring Trigger (Restaurant Eat Zone)
                        this.restaurantPos = new THREE.Vector3(blockX, 0.1, blockZ - 13);
                        const ringGeo = new THREE.RingGeometry(3.5, 4.2, 32);
                        ringGeo.rotateX(-Math.PI/2);
                        const ringMat = new THREE.MeshBasicMaterial({ color: 0xffcc00, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
                        const ring = new THREE.Mesh(ringGeo, ringMat);
                        ring.position.copy(this.restaurantPos);
                        this.scene.add(ring);
                        continue;
                    }
                    
                    if (x === 1 && z === -2) {
                        // OFFICE
                        const oGeo = new THREE.BoxGeometry(25, 60, 25);
                        const oMat = new THREE.MeshStandardMaterial({ color: 0x112244, roughness: 0.1, metalness: 0.9 });
                        const oMesh = new THREE.Mesh(oGeo, oMat);
                        oMesh.position.set(blockX, 30, blockZ);
                        oMesh.castShadow = true;
                        oMesh.receiveShadow = true;
                        this.scene.add(oMesh);
                        this.baseColliders.push(new THREE.Box3().setFromObject(oMesh));
                        
                        // Glowing Purple Ring Trigger (Office Work/Steal Zone)
                        this.officePos = new THREE.Vector3(blockX, 0.1, blockZ - 16);
                        const ringGeo = new THREE.RingGeometry(4, 4.8, 32);
                        ringGeo.rotateX(-Math.PI/2);
                        const ringMat = new THREE.MeshBasicMaterial({ color: 0xfc00ff, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
                        const ring = new THREE.Mesh(ringGeo, ringMat);
                        ring.position.copy(this.officePos);
                        this.scene.add(ring);
                        continue;
                    }
                }

                // Unique Landmarks / Custom Buildings Interceptor
                if (x === -8 && z === 0) {
                    // Checkpoint Gates at Airport Entrance
                    const gateArmMat = new THREE.MeshStandardMaterial({ color: 0xff3300, metalness: 0.2 }); // red/orange arm
                    
                    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 3.0, 8), pillarMat);
                    postL.position.set(-660, 1.5, 33);
                    this.scene.add(postL);
                    this.baseColliders.push(new THREE.Box3().setFromObject(postL));
                    
                    const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 3.0, 8), pillarMat);
                    postR.position.set(-660, 1.5, 47);
                    this.scene.add(postR);
                    this.baseColliders.push(new THREE.Box3().setFromObject(postR));
                    
                    // Left gate arm group (pivoted at postL)
                    this.airportGateLeft = new THREE.Group();
                    this.airportGateLeft.position.set(-660, 2.5, 33);
                    const armMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 7.0), gateArmMat);
                    armMeshL.position.set(0, 0, 3.5);
                    this.airportGateLeft.add(armMeshL);
                    this.scene.add(this.airportGateLeft);
                    
                    // Right gate arm group (pivoted at postR)
                    this.airportGateRight = new THREE.Group();
                    this.airportGateRight.position.set(-660, 2.5, 47);
                    const armMeshR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 7.0), gateArmMat);
                    armMeshR.position.set(0, 0, -3.5);
                    this.airportGateRight.add(armMeshR);
                    this.scene.add(this.airportGateRight);
                }

                if (isVillage && x === 9 && z === -2) {
                    // Build Premium Hollow Player Home Mansion at (720, 0.1, -160)
                    const bx = 720;
                    const bz = -160;
                    
                    const pFloor = new THREE.Mesh(new THREE.BoxGeometry(24, 0.2, 20), plasterMat);
                    pFloor.position.set(bx, 0.1, bz);
                    pFloor.receiveShadow = true;
                    this.scene.add(pFloor);
                    
                    // Left Wall
                    const wLeft = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 20), plasterMat);
                    wLeft.position.set(bx - 12, 2.5, bz);
                    wLeft.castShadow = true;
                    this.scene.add(wLeft);
                    this.baseColliders.push(new THREE.Box3().setFromObject(wLeft));
                    
                    // Right Wall
                    const wRight = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 20), plasterMat);
                    wRight.position.set(bx + 12, 2.5, bz);
                    wRight.castShadow = true;
                    this.scene.add(wRight);
                    this.baseColliders.push(new THREE.Box3().setFromObject(wRight));
                    
                    // Back Wall
                    const wBack = new THREE.Mesh(new THREE.BoxGeometry(24, 5, 0.5), plasterMat);
                    wBack.position.set(bx, 2.5, bz + 10);
                    wBack.castShadow = true;
                    this.scene.add(wBack);
                    this.baseColliders.push(new THREE.Box3().setFromObject(wBack));
                    
                    // Front Wall Left
                    const wFrontL = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 0.5), plasterMat);
                    wFrontL.position.set(bx - 7, 2.5, bz - 10);
                    wFrontL.castShadow = true;
                    this.scene.add(wFrontL);
                    this.baseColliders.push(new THREE.Box3().setFromObject(wFrontL));
                    
                    // Front Wall Right
                    const wFrontR = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 0.5), plasterMat);
                    wFrontR.position.set(bx + 7, 2.5, bz - 10);
                    wFrontR.castShadow = true;
                    this.scene.add(wFrontR);
                    this.baseColliders.push(new THREE.Box3().setFromObject(wFrontR));
                    
                    // Front Wall Top (above door)
                    const wFrontT = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 0.5), plasterMat);
                    wFrontT.position.set(bx, 4, bz - 10);
                    wFrontT.castShadow = true;
                    this.scene.add(wFrontT);
                    this.baseColliders.push(new THREE.Box3().setFromObject(wFrontT));
                    
                    // Interior Wall Left (separating bedroom)
                    const wIntL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5, 12), plasterMat);
                    wIntL.position.set(bx - 4, 2.5, bz - 4);
                    wIntL.castShadow = true;
                    this.scene.add(wIntL);
                    this.baseColliders.push(new THREE.Box3().setFromObject(wIntL));
                    
                    // Interior Wall Right (separating kitchen/gaming room)
                    const wIntR = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5, 12), plasterMat);
                    wIntR.position.set(bx + 4, 2.5, bz - 4);
                    wIntR.castShadow = true;
                    this.scene.add(wIntR);
                    this.baseColliders.push(new THREE.Box3().setFromObject(wIntR));
                    
                    // Bed base & mattress
                    const bedBase = new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 4), hutMat);
                    bedBase.position.set(bx - 8, 0.4, bz - 5);
                    this.scene.add(bedBase);
                    this.baseColliders.push(new THREE.Box3().setFromObject(bedBase));
                    
                    const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.4, 3.8), poolWaterMat);
                    mattress.position.set(bx - 8, 0.8, bz - 5);
                    this.scene.add(mattress);
                    
                    const pillow = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.2, 0.8), plasterMat);
                    pillow.position.set(bx - 8, 1.05, bz - 6.4);
                    this.scene.add(pillow);
                    
                    // Gaming Laptop Table
                    const desk = new THREE.Mesh(new THREE.BoxGeometry(3, 1.1, 1.5), hutMat);
                    desk.position.set(bx + 8, 0.65, bz - 5);
                    this.scene.add(desk);
                    this.baseColliders.push(new THREE.Box3().setFromObject(desk));
                    
                    const laptop = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.4), trimMat);
                    laptop.position.set(bx + 8, 1.225, bz - 5);
                    this.scene.add(laptop);
                    
                    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.05), poolWaterMat);
                    screen.position.set(bx + 8, 1.425, bz - 5.2);
                    screen.rotation.x = -0.2;
                    this.scene.add(screen);
                    
                    // Kitchen Counter
                    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 4), plasterMat);
                    counter.position.set(bx + 8, 0.65, bz + 4);
                    this.scene.add(counter);
                    this.baseColliders.push(new THREE.Box3().setFromObject(counter));
                    
                    // Removable Mansion Roof
                    this.mansionRoof = new THREE.Mesh(new THREE.BoxGeometry(24.5, 0.4, 20.5), plasterMat);
                    this.mansionRoof.position.set(bx, 5.2, bz);
                    this.mansionRoof.castShadow = true;
                    this.scene.add(this.mansionRoof);
                    
                    // Built-in Garage next to Mansion
                    const gFloor = new THREE.Mesh(new THREE.BoxGeometry(8, 0.2, 12), plasterMat);
                    gFloor.position.set(bx + 16, 0.1, bz - 4);
                    this.scene.add(gFloor);
                    
                    const gWallL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4, 12), plasterMat);
                    gWallL.position.set(bx + 12.2, 2, bz - 4);
                    this.scene.add(gWallL);
                    
                    const gWallR = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4, 12), plasterMat);
                    gWallR.position.set(bx + 19.8, 2, bz - 4);
                    this.scene.add(gWallR);
                    this.baseColliders.push(new THREE.Box3().setFromObject(gWallR));
                    
                    const gWallB = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 0.4), plasterMat);
                    gWallB.position.set(bx + 16, 2, bz + 2);
                    this.scene.add(gWallB);
                    this.baseColliders.push(new THREE.Box3().setFromObject(gWallB));
                    
                    const gRoof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.4, 12.2), plasterMat);
                    gRoof.position.set(bx + 16, 4.2, bz - 4);
                    this.scene.add(gRoof);
                    
                    // Add interactive green rings for sleeping/saving at Bed and laptop
                    const bedRing = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.8, 32), new THREE.MeshBasicMaterial({ color: 0x00ff66, side: THREE.DoubleSide }));
                    bedRing.rotation.x = Math.PI / 2;
                    bedRing.position.set(bx - 8, 0.15, bz - 5);
                    this.scene.add(bedRing);
                    this.objectiveRings = this.objectiveRings || [];
                    this.objectiveRings.push(bedRing);
                    
                    const laptopRing = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.5, 32), new THREE.MeshBasicMaterial({ color: 0x00ff66, side: THREE.DoubleSide }));
                    laptopRing.rotation.x = Math.PI / 2;
                    laptopRing.position.set(bx + 8, 0.15, bz - 5);
                    this.scene.add(laptopRing);
                    this.objectiveRings.push(laptopRing);
                    
                    continue; // Skip the rest of plots generation for this block!
                }
 
                // Buildings within block
                if (isAirport) {
                    // Airport Hangar
                    if (x === -9 && z === -1) {
                        const hangarMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.6, roughness: 0.4 });
                        const hangar = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 45, 16, 1, false, 0, Math.PI), hangarMat);
                        hangar.rotation.z = Math.PI / 2;
                        hangar.position.set(blockX, 0, blockZ);
                        this.scene.add(hangar);
                        this.baseColliders.push(new THREE.Box3().setFromObject(hangar));
                    }
                    
                    // Control Tower
                    if (x === -10 && z === 0) {
                        const towerMat = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, roughness: 0.6 });
                        const glassMat = new THREE.MeshStandardMaterial({ color: 0x00fffc, transparent: true, opacity: 0.5 });
                        
                        const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(3, 4, 30, 12), towerMat);
                        towerBase.position.set(blockX, 15, blockZ);
                        this.scene.add(towerBase);
                        this.baseColliders.push(new THREE.Box3().setFromObject(towerBase));

                        const towerCabin = new THREE.Mesh(new THREE.CylinderGeometry(5, 4.2, 5, 12), glassMat);
                        towerCabin.position.set(blockX, 32.5, blockZ);
                        this.scene.add(towerCabin);

                        const towerCap = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 1, 12), towerMat);
                        towerCap.position.set(blockX, 35.5, blockZ);
                        this.scene.add(towerCap);
                        
                        // Spinning radar dish on top of Control Tower cap
                        const steelMat = new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 0.8, roughness: 0.2 });
                        
                        const radarPost = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 2.0, 8), steelMat);
                        radarPost.position.set(blockX, 36.5, blockZ);
                        this.scene.add(radarPost);
                        
                        this.radarDishGroup = new THREE.Group();
                        this.radarDishGroup.position.set(blockX, 37.5, blockZ);
                        
                        const radarDish = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 0.2, 16), steelMat);
                        radarDish.rotation.x = Math.PI / 2; // face forward
                        this.radarDishGroup.add(radarDish);
                        
                        const radarArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 1.5), steelMat);
                        radarArm.position.set(0, 0, 1);
                        this.radarDishGroup.add(radarArm);
                        
                        this.scene.add(this.radarDishGroup);
                    }

                    // Airport Lounge
                    if (x === -9 && z === 0) {
                        const loungeMat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.8, roughness: 0.2 });
                        const glassMat = new THREE.MeshStandardMaterial({ color: 0x00fffc, transparent: true, opacity: 0.4, roughness: 0.1 });
                        
                        const loungeBase = new THREE.Mesh(new THREE.BoxGeometry(32, 8, 22), loungeMat);
                        loungeBase.position.set(blockX, 4, blockZ);
                        loungeBase.castShadow = true;
                        this.scene.add(loungeBase);
                        this.baseColliders.push(new THREE.Box3().setFromObject(loungeBase));
                        
                        // Glass facade
                        const glassFacade = new THREE.Mesh(new THREE.BoxGeometry(30, 6, 0.2), glassMat);
                        glassFacade.position.set(blockX, 4, blockZ - 11.1);
                        this.scene.add(glassFacade);
                    }

                    // Parked plane
                    if (Math.random() > 0.75) {
                        const plane = new THREE.Group();
                        const pm = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.3 });
                        // Fuselage
                        const fuse = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 18, 12), pm);
                        fuse.rotation.x = Math.PI/2;
                        fuse.position.y = 2.5;
                        plane.add(fuse);
                        // Wings
                        const wings = new THREE.Mesh(new THREE.BoxGeometry(20, 0.2, 4), pm);
                        wings.position.set(0, 2.5, -1);
                        plane.add(wings);
                        // Tail fin
                        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4, 2), pm);
                        tail.position.set(0, 4.5, 7.5);
                        plane.add(tail);

                        plane.position.set(blockX + (Math.random()-0.5)*20, 0, blockZ + (Math.random()-0.5)*20);
                        plane.rotation.y = Math.random() * Math.PI;
                        this.scene.add(plane);
                        this.baseColliders.push(new THREE.Box3().setFromObject(fuse));
                    }
                } else if (isPark) {
                    // Park block
                    const parkGrass = new THREE.Mesh(new THREE.PlaneGeometry(blockSize, blockSize), grassMat);
                    parkGrass.rotation.x = -Math.PI / 2;
                    parkGrass.position.set(blockX, 0.08, blockZ);
                    this.scene.add(parkGrass);

                    // Pond
                    const pond = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 0.1, 16), poolWaterMat);
                    pond.position.set(blockX, 0.1, blockZ);
                    this.scene.add(pond);

                    // Cross paths
                    const pathMat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.9 });
                    const pathH = new THREE.Mesh(new THREE.PlaneGeometry(blockSize, 4), pathMat);
                    pathH.rotation.x = -Math.PI/2;
                    pathH.position.set(blockX, 0.09, blockZ);
                    this.scene.add(pathH);

                    const pathV = new THREE.Mesh(new THREE.PlaneGeometry(4, blockSize), pathMat);
                    pathV.rotation.x = -Math.PI/2;
                    pathV.position.set(blockX, 0.09, blockZ);
                    this.scene.add(pathV);

                    // Benches
                    const benchMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
                    const bench1 = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.5, 0.8), benchMat);
                    bench1.position.set(blockX - 5, 0.3, blockZ + 3);
                    this.scene.add(bench1);
                    this.baseColliders.push(new THREE.Box3().setFromObject(bench1));

                    const bench2 = bench1.clone();
                    bench2.position.set(blockX + 5, 0.3, blockZ - 3);
                    this.scene.add(bench2);
                    this.baseColliders.push(new THREE.Box3().setFromObject(bench2));

                    // Trees
                    for (let i = 0; i < 12; i++) {
                        const tx = blockX + (Math.random() - 0.5) * (blockSize - 12);
                        const tz = blockZ + (Math.random() - 0.5) * (blockSize - 12);
                        const distToPond = Math.sqrt((tx - blockX)*(tx - blockX) + (tz - blockZ)*(tz - blockZ));
                        if (distToPond < 10) continue;

                        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3, 8), trunkMat);
                        trunk.position.set(tx, 1.5, tz);
                        trunk.castShadow = true;
                        this.scene.add(trunk);

                        const leaves = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 8), leavesMatVillage);
                        leaves.position.set(tx, 3.4, tz);
                        leaves.castShadow = true;
                        this.scene.add(leaves);
                    }
                } else {
                    const plots = isVillage ? 2 : (isResidential ? 2 : 3);
                    const plotSize = blockSize / plots;
                    
                    for(let px=0; px<plots; px++){
                        for(let pz=0; pz<plots; pz++){
                            if (Math.random() < (isVillage ? 0.35 : 0.15)) continue;

                            const bx = blockX - blockSize/2 + px*plotSize + plotSize/2;
                            const bz = blockZ - blockSize/2 + pz*plotSize + plotSize/2;
                            
                            const width = plotSize * (0.6 + Math.random()*0.3);
                            const depth = plotSize * (0.6 + Math.random()*0.3);
                            
                            // Height logic (Capped at 80.0 to prevent massive memory overhead)
                            const distToCenter = Math.sqrt(x*x + z*z);
                            let height = isVillage ? (3.5 + Math.random()*3) : (isResidential ? (4.5 + Math.random()*14) : Math.min(80.0, (12 + Math.random()*20) * (gridSize/2 - distToCenter*0.5 + 1)));

                            // Material logic & Mesh spawning
                            if (isVillage) {
                                const vStyle = Math.floor(Math.random() * 3);
                                if (vStyle === 0) {
                                    // 1. Wood Hut
                                    const hut = new THREE.Mesh(unitBox, hutMat);
                                    hut.scale.set(width, height, depth);
                                    hut.position.set(bx, height/2, bz);
                                    hut.castShadow = true;
                                    hut.receiveShadow = true;
                                    this.scene.add(hut);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(hut));

                                    // Thatch Cone Roof
                                    const roof = new THREE.Mesh(unitCone5, thatchMat);
                                    roof.scale.set(Math.max(width, depth)*0.75, 3.5, Math.max(width, depth)*0.75);
                                    roof.position.set(bx, height + 1.75, bz);
                                    roof.castShadow = true;
                                    this.scene.add(roof);

                                    // Chimney
                                    const chimney = new THREE.Mesh(unitCylinder8, chimneyMat);
                                    chimney.scale.set(0.2, 2.0, 0.2);
                                    chimney.position.set(bx + width*0.25, height + 1.0, bz + depth*0.25);
                                    chimney.castShadow = true;
                                    this.scene.add(chimney);

                                } else if (vStyle === 1) {
                                    // 2. Brick Independent House
                                    const house = new THREE.Mesh(unitBox, brickMat);
                                    house.scale.set(width, height, depth);
                                    house.position.set(bx, height/2, bz);
                                    house.castShadow = true;
                                    house.receiveShadow = true;
                                    this.scene.add(house);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(house));

                                    // Pitched Roof
                                    const roof = new THREE.Mesh(unitCone4, tileMat);
                                    roof.scale.set(Math.max(width, depth)*0.75, 4.0, Math.max(width, depth)*0.75);
                                    roof.rotation.y = Math.PI/4;
                                    roof.position.set(bx, height + 2.0, bz);
                                    roof.castShadow = true;
                                    this.scene.add(roof);

                                    // White Front Door
                                    const door = new THREE.Mesh(unitBox, doorMat);
                                    door.scale.set(1.2, 2.2, 0.1);
                                    door.position.set(bx, 1.1, bz - depth/2 - 0.02);
                                    this.scene.add(door);

                                } else {
                                    // 3. Luxury Mansion
                                    const hMansion = height * 1.2;
                                    const centralWing = new THREE.Mesh(unitBox, plasterMat);
                                    centralWing.scale.set(width * 0.8, hMansion, depth * 0.8);
                                    centralWing.position.set(bx, hMansion/2, bz);
                                    centralWing.castShadow = true;
                                    centralWing.receiveShadow = true;
                                    this.scene.add(centralWing);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(centralWing));

                                    // Flat Mansion Roof Trim
                                    const roofTrim = new THREE.Mesh(unitBox, trimMat);
                                    roofTrim.scale.set(width * 0.85, 0.3, depth * 0.85);
                                    roofTrim.position.set(bx, hMansion + 0.15, bz);
                                    this.scene.add(roofTrim);

                                    // Entrance Pillars
                                    const pxOffset = width * 0.35;
                                    const pzOffset = -depth * 0.42;

                                    const pillarL = new THREE.Mesh(unitCylinder8, pillarMat);
                                    pillarL.scale.set(0.18, hMansion, 0.18);
                                    pillarL.position.set(bx - pxOffset, hMansion/2, bz + pzOffset);
                                    pillarL.castShadow = true;
                                    this.scene.add(pillarL);

                                    const pillarR = pillarL.clone();
                                    pillarR.position.x = bx + pxOffset;
                                    this.scene.add(pillarR);

                                    // Side Garage Wing
                                    const garageW = width * 0.4;
                                    const garageH = hMansion * 0.5;
                                    const garageD = depth * 0.6;
                                    const garage = new THREE.Mesh(unitBox, garageWingMat);
                                    garage.scale.set(garageW, garageH, garageD);
                                    garage.position.set(bx + width * 0.5, garageH/2, bz);
                                    garage.castShadow = true;
                                    garage.receiveShadow = true;
                                    this.scene.add(garage);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(garage));

                                    // Swimming Pool
                                    const poolW = width * 0.5;
                                    const poolD = depth * 0.5;
                                    const poolBorder = new THREE.Mesh(unitBox, poolBorderMat);
                                    poolBorder.scale.set(poolW, 0.1, poolD);
                                    poolBorder.position.set(bx - width * 0.55, 0.05, bz);
                                    this.scene.add(poolBorder);
                                    
                                    const poolWater = new THREE.Mesh(unitBox, poolWaterMat);
                                    poolWater.scale.set(poolW * 0.9, 0.06, poolD * 0.9);
                                    poolWater.position.set(bx - width * 0.55, 0.08, bz);
                                    this.scene.add(poolWater);
                                }

                                // Trees in Village
                                if (Math.random() > 0.4) {
                                    const trunk = new THREE.Mesh(trunkGeoVillage, trunkMat);
                                    trunk.position.set(bx + (Math.random()-0.5)*8, 1.5, bz + (Math.random()-0.5)*8);
                                    trunk.castShadow = true;
                                    this.scene.add(trunk);
                                    
                                    const leaves = new THREE.Mesh(leavesGeoVillage, leavesMatVillage);
                                    leaves.position.set(trunk.position.x, 3.4, trunk.position.z);
                                    leaves.castShadow = true;
                                    this.scene.add(leaves);
                                }
                            } else if (isResidential) {
                                const style = Math.random();
                                if (style < 0.45) {
                                    // 1. Suburban House
                                    const house = new THREE.Mesh(unitBox, brickMat);
                                    house.scale.set(width, 4.5, depth);
                                    house.position.set(bx, 2.25, bz);
                                    house.castShadow = true;
                                    house.receiveShadow = true;
                                    this.scene.add(house);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(house));
                                    
                                    const roof = new THREE.Mesh(unitCone4, tileMat);
                                    roof.scale.set(Math.max(width, depth)*0.75, 3.5, Math.max(width, depth)*0.75);
                                    roof.rotation.y = Math.PI/4;
                                    roof.position.set(bx, 4.5 + 1.75, bz);
                                    this.scene.add(roof);
                                    
                                    const door = new THREE.Mesh(unitBox, doorMat);
                                    door.scale.set(1.2, 2.2, 0.1);
                                    door.position.set(bx, 1.1, bz - depth/2 - 0.02);
                                    this.scene.add(door);
                                } else if (style < 0.8) {
                                    // 2. Apartment Block
                                    const bMesh = new THREE.Mesh(unitBox, plasterMat);
                                    bMesh.scale.set(width, height, depth);
                                    bMesh.position.set(bx, height/2, bz);
                                    bMesh.castShadow = true;
                                    bMesh.receiveShadow = true;
                                    this.scene.add(bMesh);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(bMesh));
                                    
                                    // Balconies
                                    const floorHeight = 4.0;
                                    const totalFloors = Math.floor(height / floorHeight);
                                    for (let f = 1; f < totalFloors; f++) {
                                        const by = f * floorHeight;
                                        const balF = new THREE.Mesh(unitBox, balMat);
                                        balF.scale.set(width * 0.7, 0.1, 1.2);
                                        balF.position.set(bx, by, bz - depth/2 - 0.6);
                                        this.scene.add(balF);
                                        
                                        const balRailingF = new THREE.Mesh(unitBox, balGlassMat);
                                        balRailingF.scale.set(width * 0.7, 0.8, 0.05);
                                        balRailingF.position.set(bx, by + 0.4, bz - depth/2 - 1.15);
                                        this.scene.add(balRailingF);
                                    }
                                } else {
                                    // 3. Local Shop
                                    const bMesh = new THREE.Mesh(unitBox, plasterMat);
                                    bMesh.scale.set(width, height, depth);
                                    bMesh.position.set(bx, height/2, bz);
                                    this.scene.add(bMesh);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(bMesh));
                                    
                                    const glass = new THREE.Mesh(unitBox, balGlassMat);
                                    glass.scale.set(width * 0.8, height * 0.7, 0.1);
                                    glass.position.set(bx, height * 0.4, bz - depth/2 - 0.02);
                                    this.scene.add(glass);
                                }
                            } else if (isCommercial) {
                                const style = Math.random();
                                if (style < 0.35) {
                                    // 1. Gas Station
                                    const canopyH = 4.5;
                                    const canopy = new THREE.Mesh(unitBox, plasterMat);
                                    canopy.scale.set(width, 0.4, depth);
                                    canopy.position.set(bx, canopyH, bz);
                                    this.scene.add(canopy);
                                    
                                    const pMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.8 });
                                    const offsets = [
                                        [-width/2 + 1, -depth/2 + 1],
                                        [width/2 - 1, -depth/2 + 1],
                                        [-width/2 + 1, depth/2 - 1],
                                        [width/2 - 1, depth/2 - 1]
                                    ];
                                    offsets.forEach(off => {
                                        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, canopyH, 8), pMat);
                                        pillar.position.set(bx + off[0], canopyH/2, bz + off[1]);
                                        this.scene.add(pillar);
                                        this.baseColliders.push(new THREE.Box3().setFromObject(pillar));
                                    });
                                    
                                    const pumpMat = new THREE.MeshStandardMaterial({ color: 0xff3300 });
                                    const pump = new THREE.Mesh(unitBox, pumpMat);
                                    pump.scale.set(1, 1.6, 0.8);
                                    pump.position.set(bx, 0.8, bz);
                                    this.scene.add(pump);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(pump));
                                } else if (style < 0.7) {
                                    // 2. Parking Lot
                                    const lot = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ color: 0x222225, roughness: 0.9 }));
                                    lot.rotation.x = -Math.PI / 2;
                                    lot.position.set(bx, 0.06, bz);
                                    this.scene.add(lot);
                                    
                                    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
                                    for (let lx = -width/2 + 2; lx <= width/2 - 2; lx += 3) {
                                        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.1, depth * 0.8), lineMat);
                                        line.rotation.x = -Math.PI / 2;
                                        line.position.set(bx + lx, 0.07, bz);
                                        this.scene.add(line);
                                    }
                                } else {
                                    // 3. Commercial Shop
                                    const shopMat = new THREE.MeshStandardMaterial({ color: 0x222233 });
                                    const shop = new THREE.Mesh(unitBox, shopMat);
                                    shop.scale.set(width, height, depth);
                                    shop.position.set(bx, height/2, bz);
                                    this.scene.add(shop);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(shop));
                                    
                                    const sign = new THREE.Mesh(new THREE.BoxGeometry(width * 0.6, 1.2, 0.2), new THREE.MeshStandardMaterial({ color: 0x00fffc, emissive: 0x00fffc, emissiveIntensity: 2.0 }));
                                    sign.position.set(bx, height * 0.8, bz - depth/2 - 0.12);
                                    this.scene.add(sign);
                                }
                            } else {
                                // City Building - Random Style (Skyscrapers, Towers, Plazas, Apartments with PBR and Emissives)
                                const style = Math.random() < 0.08 ? 4 : Math.floor(Math.random() * 4);
                                const bMat = new THREE.MeshStandardMaterial({ map: bTex, roughness: 0.6, metalness: 0.2 });
                                const instTex = bTex.clone();
                                instTex.needsUpdate = true;
                                instTex.repeat.set(width/10, height/10);
                                bMat.map = instTex;

                                const neonPurple = new THREE.MeshBasicMaterial({ color: 0xbc00dd });
                                const neonCyan = new THREE.MeshBasicMaterial({ color: 0x00fffc });
                                const neonGold = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
                                const neonGreen = new THREE.MeshBasicMaterial({ color: 0x39ff14 });
                                const trimMetal = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.9, roughness: 0.2 });

                                if (style === 0) {
                                    // Style 0: Rectangular skyscraper with corner neon bars and top crown
                                    const bMesh = new THREE.Mesh(unitBox, bMat);
                                    bMesh.scale.set(width, height, depth);
                                    bMesh.position.set(bx, height/2, bz);
                                    bMesh.castShadow = true;
                                    bMesh.receiveShadow = true;
                                    this.scene.add(bMesh);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(bMesh));

                                    // 4 Corner neon glowing bars
                                    const barGeo = new THREE.BoxGeometry(0.2, height, 0.2);
                                    const barMat = Math.random() > 0.5 ? neonPurple : neonCyan;
                                    const offsets = [
                                        [-width/2, -depth/2],
                                        [width/2, -depth/2],
                                        [-width/2, depth/2],
                                        [width/2, depth/2]
                                    ];
                                    offsets.forEach(off => {
                                        const bar = new THREE.Mesh(barGeo, barMat);
                                        bar.position.set(bx + off[0], height/2, bz + off[1]);
                                        this.scene.add(bar);
                                    });

                                    // Floating top crown ring
                                    const crownGeo = new THREE.TorusGeometry(Math.max(width, depth) * 0.45, 0.15, 8, 16);
                                    crownGeo.rotateX(Math.PI / 2);
                                    const crown = new THREE.Mesh(crownGeo, barMat);
                                    crown.position.set(bx, height + 0.8, bz);
                                    this.scene.add(crown);

                                } else if (style === 1) {
                                    // Style 1: Cylindrical Tower with rotating neon rings and dome roof
                                    const bMesh = new THREE.Mesh(unitCylinder16, bMat);
                                    bMesh.scale.set(width/2, height, width/2);
                                    bMesh.position.set(bx, height/2, bz);
                                    bMesh.castShadow = true;
                                    bMesh.receiveShadow = true;
                                    this.scene.add(bMesh);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(bMesh));

                                    // Glowing horizontal rings
                                    const ringMat = Math.random() > 0.5 ? neonCyan : neonGold;
                                    const ringGeo = new THREE.TorusGeometry(width/2 * 1.02, 0.12, 8, 24);
                                    ringGeo.rotateX(Math.PI / 2);
                                    
                                    const r1 = new THREE.Mesh(ringGeo, ringMat);
                                    r1.position.set(bx, height * 0.4, bz);
                                    this.scene.add(r1);
                                    
                                    const r2 = new THREE.Mesh(ringGeo, ringMat);
                                    r2.position.set(bx, height * 0.8, bz);
                                    this.scene.add(r2);

                                    // Add a dome roof
                                    const dome = new THREE.Mesh(unitDomeGeo, new THREE.MeshStandardMaterial({ color: 0x112233, metalness: 0.9, roughness: 0.1 }));
                                    dome.scale.set(width/2, width/2, width/2);
                                    dome.position.set(bx, height, bz);
                                    dome.castShadow = true;
                                    this.scene.add(dome);

                                    // Spire
                                    const spire = new THREE.Mesh(unitSpireGeo, trimMetal);
                                    spire.position.set(bx, height + width/2 * 0.2 + 3, bz);
                                    spire.castShadow = true;
                                    this.scene.add(spire);

                                    // Spire tip light (red beacon)
                                    const beacon = new THREE.Mesh(unitSphere8, new THREE.MeshBasicMaterial({ color: 0xff0000 }));
                                    beacon.scale.set(0.3, 0.3, 0.3);
                                    beacon.position.set(bx, height + width/2 * 0.2 + 6, bz);
                                    this.scene.add(beacon);

                                } else if (style === 2) {
                                    // Style 2: Hexagonal/Octagonal Tower with vertical support columns
                                    const segments = Math.random() > 0.5 ? 6 : 8;
                                    const polyGeo = (segments === 6) ? unitCylinder6Tapered : unitCylinder8Tapered;
                                    const bMesh = new THREE.Mesh(polyGeo, bMat);
                                    bMesh.scale.set(width/2, height, width/2);
                                    bMesh.position.set(bx, height/2, bz);
                                    bMesh.castShadow = true;
                                    bMesh.receiveShadow = true;
                                    this.scene.add(bMesh);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(bMesh));

                                    // Columns on the vertical seams
                                    const colMat = trimMetal;
                                    const colGeo = new THREE.CylinderGeometry(0.12, 0.12, height, 8);
                                    const r = width / 2;
                                    for (let i = 0; i < segments; i++) {
                                        const theta = (i / segments) * Math.PI * 2;
                                        const col = new THREE.Mesh(colGeo, colMat);
                                        col.position.set(bx + Math.cos(theta) * r, height/2, bz + Math.sin(theta) * r);
                                        this.scene.add(col);
                                        
                                        // Glowing vertical accent lights
                                        if (i % 2 === 0) {
                                            const lightLine = new THREE.Mesh(new THREE.BoxGeometry(0.04, height * 0.9, 0.04), neonPurple);
                                            lightLine.position.set(bx + Math.cos(theta) * (r + 0.1), height/2, bz + Math.sin(theta) * (r + 0.1));
                                            lightLine.rotation.y = -theta;
                                            this.scene.add(lightLine);
                                        }
                                    }

                                    // Cone roof
                                    const coneRoofGeo = (segments === 6) ? unitCone6 : unitCone8;
                                    const coneRoof = new THREE.Mesh(coneRoofGeo, trimMetal);
                                    coneRoof.scale.set(width/2 * 1.05, 4, width/2 * 1.05);
                                    coneRoof.position.set(bx, height + 2, bz);
                                    coneRoof.castShadow = true;
                                    this.scene.add(coneRoof);

                                } else if (style === 3) {
                                    // Style 3: Tiered Plaza with terrace garden, trees, and neon billboard
                                    // Base tier (60% height)
                                    const baseH = height * 0.6;
                                    const baseM = new THREE.Mesh(unitBox, bMat);
                                    baseM.scale.set(width, baseH, depth);
                                    baseM.position.set(bx, baseH/2, bz);
                                    baseM.castShadow = true;
                                    baseM.receiveShadow = true;
                                    this.scene.add(baseM);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(baseM));
                                    
                                    // Top tier (40% height, narrower)
                                    const topH = height * 0.4;
                                    const topW = width * 0.7;
                                    const topD = depth * 0.7;
                                    
                                    const instTex2 = bTex.clone();
                                    instTex2.needsUpdate = true;
                                    instTex2.repeat.set(topW/10, topH/10);
                                    const topMat = new THREE.MeshStandardMaterial({ map: instTex2, roughness: 0.6, metalness: 0.2 });
                                    
                                    const topM = new THREE.Mesh(unitBox, topMat);
                                    topM.scale.set(topW, topH, topD);
                                    topM.position.set(bx, baseH + topH/2, bz);
                                    topM.castShadow = true;
                                    topM.receiveShadow = true;
                                    this.scene.add(topM);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(topM));

                                    // Terrace garden on the stepback
                                    const gardenGeo = new THREE.BoxGeometry(width * 0.95, 0.05, depth * 0.95);
                                    const gardenMat = new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.9 });
                                    const garden = new THREE.Mesh(gardenGeo, gardenMat);
                                    garden.position.set(bx, baseH + 0.03, bz);
                                    this.scene.add(garden);

                                    // Small tree on terrace
                                    const tTrunk = new THREE.Mesh(trunkGeoCity, trunkMat);
                                    tTrunk.position.set(bx + topW/2 + 1.5, baseH + 1.25, bz + topD/2 + 1.5);
                                    tTrunk.scale.set(0.6, 0.6, 0.6);
                                    this.scene.add(tTrunk);
                                    const tLeaves = new THREE.Mesh(leavesGeoCity, leavesMatCity);
                                    tLeaves.position.set(tTrunk.position.x, baseH + 2.0, tTrunk.position.z);
                                    tLeaves.scale.set(0.6, 0.6, 0.6);
                                    this.scene.add(tLeaves);

                                    // Large glowing neon billboard sign on front facade
                                    const signMat = Math.random() > 0.5 ? neonGreen : neonGold;
                                    const boardBack = new THREE.Mesh(new THREE.BoxGeometry(width * 0.5, baseH * 0.3, 0.2), trimMetal);
                                    boardBack.position.set(bx, baseH * 0.6, bz - depth/2 - 0.12);
                                    this.scene.add(boardBack);

                                    const boardGlow = new THREE.Mesh(new THREE.BoxGeometry(width * 0.46, baseH * 0.26, 0.1), signMat);
                                    boardGlow.position.set(bx, baseH * 0.6, bz - depth/2 - 0.2);
                                    this.scene.add(boardGlow);

                                } else {
                                    // Style 4: Luxury Apartment Block with Balconies and glowing glass railings
                                    const bMesh = new THREE.Mesh(unitBox, bMat);
                                    bMesh.scale.set(width, height, depth);
                                    bMesh.position.set(bx, height/2, bz);
                                    bMesh.castShadow = true;
                                    bMesh.receiveShadow = true;
                                    this.scene.add(bMesh);
                                    this.baseColliders.push(new THREE.Box3().setFromObject(bMesh));

                                    // Balconies
                                    const floorHeight = 4.0;
                                    const totalFloors = Math.floor(height / floorHeight);
                                    
                                    for (let f = 3; f < totalFloors; f += 4) { // Step every 4 floors for optimized performance
                                        const by = f * floorHeight;
                                        
                                        // Front Balcony
                                        const balF = new THREE.Mesh(unitBox, balMat);
                                        balF.scale.set(width * 0.7, 0.1, 1.2);
                                        balF.position.set(bx, by, bz - depth/2 - 0.6);
                                        this.scene.add(balF);
                                        
                                        const balRailingF = new THREE.Mesh(unitBox, balGlassMat);
                                        balRailingF.scale.set(width * 0.7, 0.8, 0.05);
                                        balRailingF.position.set(bx, by + 0.4, bz - depth/2 - 1.15);
                                        this.scene.add(balRailingF);
                                        
                                        // Add thin neon edge along balcony floor
                                        const edgeF = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.04, 0.04), neonCyan);
                                        edgeF.position.set(bx, by + 0.02, bz - depth/2 - 1.22);
                                        this.scene.add(edgeF);

                                        // Back Balcony
                                        const balB = new THREE.Mesh(unitBox, balMat);
                                        balB.scale.set(width * 0.7, 0.1, 1.2);
                                        balB.position.set(bx, by, bz + depth/2 + 0.6);
                                        this.scene.add(balB);
                                        
                                        const balRailingB = new THREE.Mesh(unitBox, balGlassMat);
                                        balRailingB.scale.set(width * 0.7, 0.8, 0.05);
                                        balRailingB.position.set(bx, by + 0.4, bz + depth/2 + 1.15);
                                        this.scene.add(balRailingB);

                                        const edgeB = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.04, 0.04), neonCyan);
                                        edgeB.position.set(bx, by + 0.02, bz + depth/2 + 1.22);
                                        this.scene.add(edgeB);
                                    }
                                }
                            }

                                // Random City Trees
                                if (Math.random() > 0.85) {
                                    const trunk = new THREE.Mesh(trunkGeoCity, trunkMat);
                                    trunk.position.set(bx + (Math.random()-0.5)*6, 1.25, bz + (Math.random()-0.5)*6);
                                    trunk.castShadow = true;
                                    this.scene.add(trunk);
                                    
                                    const leaves = new THREE.Mesh(leavesGeoCity, leavesMatCity);
                                    leaves.position.set(trunk.position.x, 2.8, trunk.position.z);
                                    leaves.castShadow = true;
                                    this.scene.add(leaves);
                                }
                            }
                        }
                    }
                
                // Spawn Ambient Drivable Traffic (Cars, Trucks, Bikes) - 500% density increase
                if (!isOcean) {
                    const carCount = Math.floor(Math.random() * 3) + 1; // 1 to 3 vehicles per block
                    for (let i = 0; i < carCount; i++) {
                        const laneOffset = (i % 2 === 0 ? 0.35 : -0.35) * roadWidth;
                        const carPos = new THREE.Vector3(
                            blockX + (Math.random() - 0.5) * blockSize, 
                            0.0, 
                            blockZ + blockSize/2 + roadWidth/2 + laneOffset
                        );
                        const types = ['car', 'sports', 'suv', 'truck', 'bike', 'taxi'];
                        const randType = types[Math.floor(Math.random() * types.length)];
                        const v = new Vehicle(this.scene, carPos, false, randType);
                        v.mesh.rotation.y = Math.random() > 0.5 ? Math.PI/2 : -Math.PI/2;
                        v.spawnDriver();
                        this.ambientVehicles.push(v);
                    }
                }
                
                // Spawn Pedestrians strictly on sidewalks - 500% density increase
                if (!isOcean && !isAirport) {
                    const pedCount = Math.floor(Math.random() * 4) + 2; // 2 to 5 pedestrians per block
                    for (let i = 0; i < pedCount; i++) {
                        const side = Math.random() > 0.5 ? 29 : -29;
                        const pedPos = Math.random() > 0.5 
                            ? new THREE.Vector3(blockX + side + (Math.random()-0.5)*2, 0.1, blockZ + (Math.random()-0.5)*blockSize)
                            : new THREE.Vector3(blockX + (Math.random()-0.5)*blockSize, 0.1, blockZ + side + (Math.random()-0.5)*2);
                        const p = new Pedestrian(this.scene, pedPos);
                        this.pedestrians.push(p);
                    }
                }

                // Spawn traffic light at intersection corners (City district only)
                if (isCity && x < 8 && z < 8) {
                    const intX = blockX + 40;
                    const intZ = blockZ + 40;
                    
                    // Pole
                    const poleGeo = new THREE.CylinderGeometry(0.12, 0.12, 8, 8);
                    const poleMat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.8 });
                    const pole = new THREE.Mesh(poleGeo, poleMat);
                    pole.position.set(intX + 11, 4, intZ - 11);
                    this.scene.add(pole);
                    
                    // Arm
                    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 4), poleMat);
                    arm.position.set(intX + 11, 8, intZ - 9);
                    this.scene.add(arm);
                    
                    // Light Box
                    const boxGeo = new THREE.BoxGeometry(0.6, 1.8, 0.6);
                    const boxMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 });
                    const box = new THREE.Mesh(boxGeo, boxMat);
                    box.position.set(intX + 11, 7.2, intZ - 7);
                    this.scene.add(box);
                    
                    // Lenses (Red, Yellow, Green)
                    const redLens = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.15), new THREE.MeshBasicMaterial({ color: 0x220000 }));
                    redLens.position.set(intX + 11, 7.8, intZ - 6.7);
                    this.scene.add(redLens);
                    
                    const yelLens = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.15), new THREE.MeshBasicMaterial({ color: 0x222200 }));
                    yelLens.position.set(intX + 11, 7.2, intZ - 6.7);
                    this.scene.add(yelLens);
                    
                    const grnLens = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.15), new THREE.MeshBasicMaterial({ color: 0x002200 }));
                    grnLens.position.set(intX + 11, 6.6, intZ - 6.7);
                    this.scene.add(grnLens);
                    
                    this.trafficLights.push({ redLens, yelLens, grnLens });
                }
            }
        }

        // Restore scene.add to standard behavior
        this.scene.add = oldSceneAdd;

        // Build Spatial Grid for broad-phase AABB collision culling
        this.colliderGrid = {};
        if (this.baseColliders) {
            this.baseColliders.forEach(c => {
                const minGridX = Math.floor(c.min.x / 80);
                const maxGridX = Math.floor(c.max.x / 80);
                const minGridZ = Math.floor(c.min.z / 80);
                const maxGridZ = Math.floor(c.max.z / 80);
                
                for (let gx = minGridX; gx <= maxGridX; gx++) {
                    for (let gz = minGridZ; gz <= maxGridZ; gz++) {
                        const key = `${gx},${gz}`;
                        if (!this.colliderGrid[key]) this.colliderGrid[key] = [];
                        this.colliderGrid[key].push(c);
                    }
                }
            });
        }
    }

    getCollidersNear(pos, radius = 10) {
        const colliders = [];
        const gx = Math.floor(pos.x / 80);
        const gz = Math.floor(pos.z / 80);
        
        for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
                const key = `${gx + dx},${gz + dz}`;
                const cellColliders = this.colliderGrid[key];
                if (cellColliders) {
                    for (let c of cellColliders) {
                        if (!colliders.includes(c)) {
                            colliders.push(c);
                        }
                    }
                }
            }
        }
        return colliders;
    }

    updateSpeedLines(delta) {
        const canvas = document.getElementById('speed-lines-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        
        if (this.graphicsQuality === 'low') {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            return;
        }
        
        if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
            canvas.width = window.innerWidth;
            canvas.height = window.innerHeight;
        }
        
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        let speedRatio = 0;
        if (this.drivingState && this.playerVehicle) {
            speedRatio = Math.abs(this.playerVehicle.velocity) / this.playerVehicle.maxSpeed;
        } else if (this.player) {
            const horizontalVel = new THREE.Vector3(this.player.velocity.x, 0, this.player.velocity.z);
            speedRatio = horizontalVel.length() / this.player.speed;
            if (this.input.keys.sprint) {
                speedRatio = speedRatio / this.player.sprintMultiplier;
            }
        }
        
        if (speedRatio > 0.6) {
            const intensity = (speedRatio - 0.6) / 0.4;
            const numLines = Math.floor(intensity * 40);
            const centerX = canvas.width / 2;
            const centerY = canvas.height / 2;
            const maxRadius = Math.sqrt(centerX * centerX + centerY * centerY);
            
            ctx.strokeStyle = `rgba(255, 255, 255, ${intensity * 0.45})`;
            ctx.lineWidth = 1.5;
            
            for (let i = 0; i < numLines; i++) {
                const angle = Math.random() * Math.PI * 2;
                const startRadius = maxRadius * (0.4 + Math.random() * 0.3);
                const lineLength = maxRadius * (0.1 + Math.random() * 0.2);
                
                const startX = centerX + Math.cos(angle) * startRadius;
                const startY = centerY + Math.sin(angle) * startRadius;
                const endX = centerX + Math.cos(angle) * (startRadius + lineLength);
                const endY = centerY + Math.sin(angle) * (startRadius + lineLength);
                
                ctx.beginPath();
                ctx.moveTo(startX, startY);
                ctx.lineTo(endX, endY);
                ctx.stroke();
            }
        }
    }

    clearMissionObjects() {
        if (this.missionObjectsGroup) {
            this.scene.remove(this.missionObjectsGroup);
        }
        this.missionObjectsGroup = new THREE.Group();
        this.scene.add(this.missionObjectsGroup);
        
        if (this.enemies) {
            this.enemies.forEach(e => {
                if (e.mesh) this.scene.remove(e.mesh);
            });
        }
        if (this.vehicles) {
            this.vehicles.forEach(v => {
                if (v.mesh) this.scene.remove(v.mesh);
            });
        }
        
        this.enemies = [];
        this.vehicles = [];
        this.colliders = []; // Specific mission colliders
        
        this.thiefVehicle = null;
        this.playerVehicle = null;
        this.checkpoint = null;
        this.boss = null;
        
        if (this.sceneObjectiveGroup) {
            this.scene.remove(this.sceneObjectiveGroup);
            this.sceneObjectiveGroup = null;
        }
        this.objectiveMarker = null;
        this.objectiveMarkers = [];
        this.objectiveRings = [];
        this.objectiveBeams = [];
        this.cargoMarker = null;
        this.vaultMarker = null;
    }

    setObjectiveMarkers(positions) {
        // positions can be a single Vector3, or an array of Vector3s
        const posArray = Array.isArray(positions) ? positions : (positions ? [positions] : []);
        this.objectiveMarkers = posArray; // save for minimap rendering
        
        // Remove existing scene objective visual groups
        if (this.sceneObjectiveGroup) {
            this.scene.remove(this.sceneObjectiveGroup);
        }
        this.sceneObjectiveGroup = new THREE.Group();
        this.scene.add(this.sceneObjectiveGroup);
        
        this.objectiveRings = [];
        this.objectiveBeams = [];

        posArray.forEach(pos => {
            // Spinning 3D ring on the ground
            const ringGeo = new THREE.RingGeometry(4, 4.8, 32);
            ringGeo.rotateX(-Math.PI/2);
            const ringMat = new THREE.MeshBasicMaterial({ color: 0xff0055, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.position.copy(pos);
            ring.position.y = 0.15; // avoid z-fighting
            this.sceneObjectiveGroup.add(ring);
            this.objectiveRings.push(ring);

            // Skyward neon beacon beam (visible from far away)
            const beamGeo = new THREE.CylinderGeometry(2.0, 2.0, 150, 16, 1, true);
            const beamMat = new THREE.MeshBasicMaterial({
                color: 0xff0055,
                transparent: true,
                opacity: 0.35,
                side: THREE.DoubleSide
            });
            const beam = new THREE.Mesh(beamGeo, beamMat);
            beamGeo.translate(0, 75, 0); // origin at bottom
            beam.position.copy(pos);
            beam.position.y = 0.1;
            this.sceneObjectiveGroup.add(beam);
            this.objectiveBeams.push(beam);
        });
    }

    setObjectiveMarker(position) {
        this.objectiveMarker = position; // Maintain backward compatibility
        this.setObjectiveMarkers(position);
    }

    addWantedLevel(level) {
        if (this.wantedLevel < level) {
            this.wantedLevel = level;
            this.updateHUD();
            this.policeSpawnTimer = 0; // instantly spawn
        }
    }

    updateHUD() {
        const moneyEl = document.getElementById('hud-money');
        const wantedEl = document.getElementById('hud-wanted');
        if (moneyEl) moneyEl.textContent = `$${this.money}`;
        if (wantedEl) {
            let stars = '';
            for (let i = 0; i < this.wantedLevel; i++) {
                stars += '★ ';
            }
            wantedEl.textContent = stars.trim();
        }
        
        // Vehicle health bar: show when driving, hide when on foot
        let vehHealthEl = document.getElementById('hud-veh-health');
        if (!vehHealthEl) {
            vehHealthEl = document.createElement('div');
            vehHealthEl.id = 'hud-veh-health';
            vehHealthEl.style.cssText = `
                position: fixed; bottom: 60px; left: 20px;
                display: flex; align-items: center; gap: 8px;
                font-family: 'Outfit', monospace; font-size: 12px;
                color: #00fffc; opacity: 0; transition: opacity 0.3s;
                pointer-events: none; z-index: 1000;
            `;
            vehHealthEl.innerHTML = `
                <span style="font-size:16px;">🚗</span>
                <div style="width: 90px; height: 6px; background: rgba(255,255,255,0.2); border-radius: 3px; overflow:hidden;">
                    <div id="hud-veh-fill" style="height:100%; width:100%; background: #00fffc; border-radius:3px; transition: width 0.2s, background 0.3s;"></div>
                </div>
                <span id="hud-veh-pct" style="font-size:11px; min-width:30px;">100%</span>
            `;
            document.getElementById('hud') && document.getElementById('hud').appendChild(vehHealthEl);
        }
        
        if (this.drivingState && this.playerVehicle) {
            const pct = Math.max(0, Math.min(100, (this.playerVehicle.health / this.playerVehicle.maxHealth) * 100));
            const fill = document.getElementById('hud-veh-fill');
            const pctEl = document.getElementById('hud-veh-pct');
            if (fill) {
                fill.style.width = `${pct}%`;
                fill.style.background = pct > 60 ? '#00fffc' : pct > 25 ? '#ffaa00' : '#ff3300';
            }
            if (pctEl) pctEl.textContent = `${Math.round(pct)}%`;
            vehHealthEl.style.opacity = '1';
        } else {
            vehHealthEl.style.opacity = '0';
        }
    }

    spawnWantedStars() {
        // Clear old stars
        if (this.wantedStarsList) {
            this.wantedStarsList.forEach(star => this.scene.remove(star));
        }
        this.wantedStarsList = [];
        
        // Spawn 10 stars around the city intersections
        const starGeo = new THREE.ConeGeometry(0.6, 1.2, 5);
        starGeo.rotateX(Math.PI);
        const starMat = new THREE.MeshStandardMaterial({ color: 0xffd700, emissive: 0xffcc00, emissiveIntensity: 1.5 });
        
        const coords = [
            [-2, -2], [-2, 2], [2, -2], [2, 2],
            [-4, 0], [4, 0], [0, -4], [0, 4],
            [-6, -6], [6, 6]
        ];
        
        coords.forEach(grid => {
            const starMesh = new THREE.Mesh(starGeo, starMat);
            starMesh.position.set(grid[0]*80 + 40, 1.2, grid[1]*80 + 40);
            this.scene.add(starMesh);
            this.wantedStarsList.push(starMesh);
        });
    }

    spawnMissionGiver() {
        if (this.missionGiverMesh) {
            this.scene.remove(this.missionGiverMesh);
            this.missionGiverMesh = null;
        }
        if (this.missionGiverRing) {
            this.scene.remove(this.missionGiverRing);
            this.missionGiverRing = null;
        }
        
        // Place Ken at Office entrance: block x = 1, z = -2 (blockX = 80, blockZ = -160)
        const kenPos = new THREE.Vector3(76, 1.0, -176);
        
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xffccaa, roughness: 0.6 });
        const suitMat = new THREE.MeshStandardMaterial({ color: 0xaa2222, roughness: 0.4 }); // red suit
        const hairMat = new THREE.MeshStandardMaterial({ color: 0xffcc00, roughness: 0.5 }); // blonde
        const glassesMat = new THREE.MeshStandardMaterial({ color: 0x010101, metalness: 0.9, roughness: 0.1 });
        
        this.missionGiverMesh = new THREE.Group();
        // Head
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 16), skinMat);
        head.position.y = 1.65;
        this.missionGiverMesh.add(head);
        
        // Shades
        const shades = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.04), glassesMat);
        shades.position.set(0, 1.68, -0.22);
        this.missionGiverMesh.add(shades);
        
        // Hair
        const hair = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.18, 0.48), hairMat);
        hair.position.set(0, 1.8, 0.02);
        this.missionGiverMesh.add(hair);
        
        // Torso
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.8, 12), suitMat);
        torso.position.y = 1.05;
        this.missionGiverMesh.add(torso);
        
        // Arms
        const armGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.6, 8);
        const leftArm = new THREE.Mesh(armGeo, suitMat);
        leftArm.position.set(-0.42, 1.05, 0);
        this.missionGiverMesh.add(leftArm);
        const rightArm = new THREE.Mesh(armGeo, suitMat);
        rightArm.position.set(0.42, 1.05, 0);
        this.missionGiverMesh.add(rightArm);
        
        // Legs
        const legGeo = new THREE.CylinderGeometry(0.12, 0.1, 0.65, 8);
        const lLeg = new THREE.Mesh(legGeo, suitMat);
        lLeg.position.set(-0.16, 0.325, 0);
        this.missionGiverMesh.add(lLeg);
        const rLeg = new THREE.Mesh(legGeo, suitMat);
        rLeg.position.set(0.16, 0.325, 0);
        this.missionGiverMesh.add(rLeg);
        
        this.missionGiverMesh.position.copy(kenPos);
        this.missionGiverMesh.lookAt(kenPos.clone().add(new THREE.Vector3(0, 0, 1)));
        this.scene.add(this.missionGiverMesh);
        
        // Contact Ring Trigger
        const ringGeo = new THREE.RingGeometry(3.0, 3.6, 32);
        ringGeo.rotateX(-Math.PI/2);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xffcc00, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
        this.missionGiverRing = new THREE.Mesh(ringGeo, ringMat);
        this.missionGiverRing.position.copy(kenPos);
        this.missionGiverRing.position.y = 0.12;
        this.scene.add(this.missionGiverRing);
        
        this.setObjectiveMarker(kenPos);
    }

    startMissionDialogue() {
        this.isRunning = false;
        document.exitPointerLock();
        
        const mission = this.missionManager.getCurrentMission();
        const speaker = document.getElementById('dialogue-speaker');
        const text = document.getElementById('dialogue-text');
        const screen = document.getElementById('dialogue-screen');
        
        if (speaker && text && screen) {
            speaker.textContent = "Ken";
            if (mission) {
                text.textContent = `"${mission.dialogue || 'Hey kid, I got a job for you. Are you ready?'}"`;
            } else {
                text.textContent = `"You did it all, kid. There is nothing left. The city is yours!"`;
            }
            screen.classList.remove('hidden');
            screen.classList.add('active');
        }
        
        const handleDialogueAccept = (e) => {
            if (e.code === 'Space' || e.key === ' ') {
                window.removeEventListener('keydown', handleDialogueAccept);
                if (screen) {
                    screen.classList.remove('active');
                    screen.classList.add('hidden');
                }
                if (mission) {
                    this.loadCurrentMission();
                    document.body.requestPointerLock();
                    this.isRunning = true;
                    this.clock.start();
                    this.animate();
                } else {
                    document.body.requestPointerLock();
                    this.isRunning = true;
                    this.clock.start();
                    this.animate();
                }
            }
        };
        window.addEventListener('keydown', handleDialogueAccept);
    }

    spawnPolice() {
        let playerPos = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.position : this.player.mesh.position;
        
        const angle = Math.random() * Math.PI * 2;
        const dist = 55 + Math.random() * 20;
        const spawnPos = new THREE.Vector3(
            playerPos.x + Math.cos(angle) * dist,
            0,
            playerPos.z + Math.sin(angle) * dist
        );
        
        if (this.isPositionInOcean(spawnPos)) {
            spawnPos.copy(playerPos).add(new THREE.Vector3((Math.random()-0.5)*30, 0, (Math.random()-0.5)*30));
        }
        
        const level = this.wantedLevel;
        
        if (level === 1) {
            const cop = new Enemy(this.scene, spawnPos, 'normal');
            cop.mesh.traverse(child => {
                if (child.isMesh && child.material && child.material.color) {
                    child.material.color.setHex(0x0022aa); // Blue uniform
                }
            });
            cop.speed = 4.5; // slow observation
            cop.isCop = true;
            this.enemies.push(cop);
            console.log("[Police] Spawned foot officer for observation.");
        } else if (level === 2) {
            if (Math.random() < 0.65) {
                const copCar = new Vehicle(this.scene, spawnPos, false, 'police');
                copCar.waypoints = [playerPos.clone()];
                copCar.spawnDriver();
                this.ambientVehicles.push(copCar);
            } else {
                const cop = new Enemy(this.scene, spawnPos, 'normal');
                cop.mesh.traverse(child => {
                    if (child.isMesh && child.material && child.material.color) {
                        child.material.color.setHex(0x0022aa);
                    }
                });
                cop.speed = 6.5;
                cop.isCop = true;
                this.enemies.push(cop);
            }
        } else if (level === 3) {
            const copCar = new Vehicle(this.scene, spawnPos, false, 'police');
            copCar.waypoints = [playerPos.clone()];
            copCar.spawnDriver();
            this.ambientVehicles.push(copCar);
            
            if (Math.random() < 0.5) {
                const dronePos = spawnPos.clone().add(new THREE.Vector3(0, 6, 0));
                const drone = new Drone(this.scene, dronePos);
                this.enemies.push(drone);
            }
        } else if (level === 4) {
            const copCar = new Vehicle(this.scene, spawnPos, false, 'police');
            copCar.waypoints = [playerPos.clone()];
            copCar.spawnDriver();
            this.ambientVehicles.push(copCar);
            
            const offsetPos = spawnPos.clone().add(new THREE.Vector3(4, 1.0, 4));
            const cop = new Enemy(this.scene, offsetPos, 'normal');
            cop.mesh.traverse(child => {
                if (child.isMesh && child.material && child.material.color) {
                    child.material.color.setHex(0x0022aa);
                }
            });
            cop.speed = 6.5;
            cop.isCop = true;
            this.enemies.push(cop);
            
            this.spawnRoadblock();
        } else if (level === 5) {
            const copCar1 = new Vehicle(this.scene, spawnPos, false, 'police');
            copCar1.waypoints = [playerPos.clone()];
            copCar1.spawnDriver();
            copCar1.maxSpeed = 46;
            this.ambientVehicles.push(copCar1);
            
            const dronePos1 = spawnPos.clone().add(new THREE.Vector3(-6, 6, -6));
            const drone1 = new Drone(this.scene, dronePos1);
            this.enemies.push(drone1);
            
            const dronePos2 = spawnPos.clone().add(new THREE.Vector3(6, 6, 6));
            const drone2 = new Drone(this.scene, dronePos2);
            this.enemies.push(drone2);
            
            this.spawnRoadblock();
        }
    }

    spawnRoadblock() {
        let playerPos = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.position : this.player.mesh.position;
        
        let forwardDir = new THREE.Vector3(0, 0, -1);
        if (this.drivingState && this.playerVehicle) {
            forwardDir.applyQuaternion(this.playerVehicle.mesh.quaternion);
        } else {
            forwardDir.applyQuaternion(this.player.mesh.quaternion);
        }
        
        const gridX = Math.round((playerPos.x - 40) / 80);
        const gridZ = Math.round((playerPos.z - 40) / 80);
        
        let targetGridX = gridX;
        let targetGridZ = gridZ;
        let blockAngle = 0;
        let perpendicularVector = new THREE.Vector3(0, 0, 1);
        
        if (Math.abs(forwardDir.x) > Math.abs(forwardDir.z)) {
            if (forwardDir.x > 0) {
                targetGridX = gridX + 1;
                blockAngle = -Math.PI / 2;
            } else {
                targetGridX = gridX - 1;
                blockAngle = Math.PI / 2;
            }
            perpendicularVector.set(0, 0, 1);
        } else {
            if (forwardDir.z > 0) {
                targetGridZ = gridZ + 1;
                blockAngle = Math.PI;
            } else {
                targetGridZ = gridZ - 1;
                blockAngle = 0;
            }
            perpendicularVector.set(1, 0, 0);
        }
        
        if (targetGridX < -16 || targetGridX > 15 || targetGridZ < -16 || targetGridZ > 8) {
            return;
        }
        
        const targetIntersectionPos = new THREE.Vector3(targetGridX * 80 + 40, 0, targetGridZ * 80 + 40);
        if (this.isPositionInOcean(targetIntersectionPos)) {
            return;
        }
        
        if (!this.activeRoadblocks) this.activeRoadblocks = [];
        
        for (let rb of this.activeRoadblocks) {
            if (rb.position.distanceTo(targetIntersectionPos) < 20) {
                return;
            }
        }
        
        const rbData = {
            position: targetIntersectionPos.clone(),
            elements: []
        };
        
        const pos1 = targetIntersectionPos.clone().add(perpendicularVector.clone().multiplyScalar(4.5));
        const pos2 = targetIntersectionPos.clone().add(perpendicularVector.clone().multiplyScalar(-4.5));
        
        const car1 = new Vehicle(this.scene, pos1, false, 'police');
        car1.mesh.rotation.y = blockAngle;
        car1.spawnDriver();
        car1.velocity = 0;
        car1.isRoadblockCop = true;
        this.ambientVehocks = this.ambientVehicles || []; // safety
        this.ambientVehicles.push(car1);
        rbData.elements.push(car1);
        
        const car2 = new Vehicle(this.scene, pos2, false, 'police');
        car2.mesh.rotation.y = blockAngle;
        car2.spawnDriver();
        car2.velocity = 0;
        car2.isRoadblockCop = true;
        this.ambientVehicles.push(car2);
        rbData.elements.push(car2);
        
        let forwardOffset = new THREE.Vector3(0, 0, -1).applyQuaternion(car1.mesh.quaternion).multiplyScalar(5);
        const coneMat = new THREE.MeshStandardMaterial({ color: 0xff5500, roughness: 0.5 });
        const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
        
        for (let offsetSign of [-7.0, -2.5, 2.5, 7.0]) {
            const conePos = targetIntersectionPos.clone()
                .add(perpendicularVector.clone().multiplyScalar(offsetSign))
                .add(forwardOffset);
            
            const coneGroup = new THREE.Group();
            
            const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.8), coneMat);
            base.position.y = 0.025;
            coneGroup.add(base);
            
            const cone = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.6, 8), coneMat);
            cone.position.y = 0.3;
            coneGroup.add(cone);
            
            const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.15, 8), stripeMat);
            stripe.position.y = 0.35;
            coneGroup.add(stripe);
            
            coneGroup.position.copy(conePos);
            this.scene.add(coneGroup);
            rbData.elements.push(coneGroup);
            
            this.baseColliders.push(new THREE.Box3().setFromObject(coneGroup));
        }
        
        this.activeRoadblocks.push(rbData);
        console.log("[Police] Roadblock spawned at intersection:", targetGridX, targetGridZ);
    }

    spawnMoneyPickup(position, amount) {
        if (!this.moneyPickupsList) this.moneyPickupsList = [];
        
        const pickupGroup = new THREE.Group();
        pickupGroup.position.copy(position);
        pickupGroup.position.y = 0.5;
        
        const mat = new THREE.MeshBasicMaterial({ color: 0x39ff14 });
        const cashMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 8), mat);
        cashMesh.rotation.x = Math.PI / 2;
        pickupGroup.add(cashMesh);
        
        pickupGroup.userData = { amount: amount };
        
        this.scene.add(pickupGroup);
        this.moneyPickupsList.push(pickupGroup);
    }

    startSideJob(jobType) {
        if (this.sideJobActive) {
            this.cancelSideJob("Side Job Cancelled.");
            return;
        }
        
        this.sideJobActive = true;
        this.sideJobType = jobType;
        this.sideJobTimer = 60.0;
        
        this.clearMissionObjects();
        this.currentMissionData = null;
        
        if (jobType === 'taxi') {
            const rx = Math.floor(Math.random() * 16) - 8;
            const rz = Math.floor(Math.random() * 15) - 8;
            const passPos = new THREE.Vector3(rx * 80 + 40, 0.1, rz * 80 + 40);
            
            this.passengerNPC = new Pedestrian(this.scene, passPos);
            this.passengerNPC.mesh.traverse(child => {
                if (child.isMesh && child.material && child.material.color) {
                    child.material.color.setHex(0xffff00); // yellow clothes
                }
            });
            this.pedestrians.push(this.passengerNPC);
            this.setObjectiveMarker(passPos);
            
            this.sideJobStage = 'pickup';
            ui.updateMission("TAXI FARE", "Pick up the yellow passenger marked on the map.");
            
        } else if (jobType === 'vigilante') {
            const rx = Math.floor(Math.random() * 16) - 8;
            const rz = Math.floor(Math.random() * 15) - 8;
            const crimPos = new THREE.Vector3(rx * 80 + 40, 0, rz * 80 + 40);
            
            this.criminalVehicle = new Vehicle(this.scene, crimPos, true, 'sports');
            this.criminalVehicle.spawnDriver();
            this.ambientVehicles.push(this.criminalVehicle);
            this.setObjectiveMarker(crimPos);
            
            this.sideJobStage = 'hunt';
            ui.updateMission("VIGILANTE", "Chase and destroy the criminal sports car marked on the map!");
            
        } else if (jobType === 'paramedic') {
            const rx = Math.floor(Math.random() * 16) - 8;
            const rz = Math.floor(Math.random() * 15) - 8;
            const citizenPos = new THREE.Vector3(rx * 80 + 40, 0.1, rz * 80 + 40);
            
            this.injuredNPC = new Pedestrian(this.scene, citizenPos);
            this.injuredNPC.mesh.rotation.z = Math.PI / 2; // lying down
            this.injuredNPC.speed = 0;
            this.pedestrians.push(this.injuredNPC);
            this.setObjectiveMarker(citizenPos);
            
            this.sideJobStage = 'rescue';
            ui.updateMission("PARAMEDIC", "Rescue the injured citizen marked on the map.");
        }
        audio.playImpactSound();
    }

    cancelSideJob(failMessage) {
        this.sideJobActive = false;
        this.objectiveMarker = null;
        
        if (this.passengerNPC && this.passengerNPC.mesh) this.scene.remove(this.passengerNPC.mesh);
        if (this.injuredNPC && this.injuredNPC.mesh) this.scene.remove(this.injuredNPC.mesh);
        if (this.criminalVehicle && this.criminalVehicle.mesh) this.scene.remove(this.criminalVehicle.mesh);
        
        ui.updateMission("JOB FAILED", failMessage);
        audio.playImpactSound();
        this.spawnMissionGiver();
    }

    startGame() {
        this.isRunning = true;
        
        if (!this.player) {
            this.player = new Player(this.scene, this.camera, new THREE.Vector3(70, 1, -180));
        } else {
            this.player.health = this.player.maxHealth;
            this.player.mesh.position.set(70, 1, -180);
            ui.updateHealth(100, 100);
        }
        
        this.clearMissionObjects();
        this.currentMissionData = null;
        this.objectiveMarker = null;
        
        this.applyGraphicsQuality();
        this.spawnMissionGiver();
        ui.updateMission("OPERATION SUNSHINE", "Go to Ken (marked in yellow) to accept mission.");
        this.updateHUD();
        this.spawnWantedStars();
        
        document.body.requestPointerLock();
        
        this.clock.start();
        audio.startTrafficRumble();
        this.animate();
    }

    startNextMission() {
        this.missionManager.completeMission();
        const next = this.missionManager.getCurrentMission();
        
        if (!next) {
            this.isRunning = false;
            document.exitPointerLock();
            ui.triggerSecretEnding();
        } else {
            this.player.health = this.player.maxHealth;
            ui.updateHealth(100, 100);
            
            this.clearMissionObjects();
            this.currentMissionData = null;
            this.objectiveMarker = null;
            
            this.spawnMissionGiver();
            this.updateHUD();
            
            document.body.requestPointerLock();
            
            this.isRunning = true;
            this.clock.start();
            this.animate();
        }
    }

    retryMission() {
        this.player.health = this.player.maxHealth;
        ui.updateHealth(100, 100);
        this.loadCurrentMission();
        document.body.requestPointerLock();
        
        this.isRunning = true;
        this.clock.start();
        this.animate();
    }

    loadCurrentMission() {
        this.clearMissionObjects();
        
        // Clear Ken during active missions
        if (this.missionGiverMesh) this.scene.remove(this.missionGiverMesh);
        if (this.missionGiverRing) this.scene.remove(this.missionGiverRing);
        this.missionGiverMesh = null;
        this.missionGiverRing = null;
        
        const mission = this.missionManager.getCurrentMission();
        if (mission) {
            mission.setup(this);
            this.currentMissionData = mission;
        }
    }

    getSkyState(progress, cycleTime = 420) {
        let state = {
            topColor: new THREE.Color(),
            bottomColor: new THREE.Color(),
            dirColor: new THREE.Color(),
            dirIntensity: 0.0,
            ambientIntensity: 0.0,
            starsVisibility: 0.0,
            fogDensity: 0.002
        };

        const cSunriseZenith = new THREE.Color(0x1a2a6c);
        const cSunriseHorizon = new THREE.Color(0xff7e5f);
        const cDayZenith = new THREE.Color(0x1a82b8);
        const cDayHorizon = new THREE.Color(0xa1dbf1);
        const cSunsetZenith = new THREE.Color(0x40165c);
        const cSunsetHorizon = new THREE.Color(0xff6b6b);
        const cDuskZenith = new THREE.Color(0x140e2b);
        const cDuskHorizon = new THREE.Color(0x351b5c);
        const cNightZenith = new THREE.Color(0x020205);
        const cNightHorizon = new THREE.Color(0x060612);

        let t = 0;
        if (progress < 30) {
            // Sunrise: 0s to 30s
            t = progress / 30;
            state.topColor.lerpColors(cNightZenith, cSunriseZenith, t);
            state.bottomColor.lerpColors(cNightHorizon, cSunriseHorizon, t);
            state.dirColor.setHex(0xffaa44);
            state.dirIntensity = THREE.MathUtils.lerp(0.5, 3.5, t);
            state.ambientIntensity = THREE.MathUtils.lerp(1.0, 2.2, t);
            state.starsVisibility = 1.0 - t;
        } else if (progress < 250) {
            // Day: 30s to 250s
            t = (progress - 30) / (250 - 30);
            state.topColor.lerpColors(cSunriseZenith, cDayZenith, Math.min(1.0, t * 5.0));
            state.bottomColor.lerpColors(cSunriseHorizon, cDayHorizon, Math.min(1.0, t * 5.0));
            state.dirColor.setHex(0xfffae6);
            state.dirIntensity = 5.0; // peak directional intensity
            state.ambientIntensity = 3.0; // peak ambient intensity
            state.starsVisibility = 0.0;
        } else if (progress < 300) {
            // Sunset: 250s to 300s
            t = (progress - 250) / (300 - 250);
            state.topColor.lerpColors(cDayZenith, cSunsetZenith, t);
            state.bottomColor.lerpColors(cDayHorizon, cSunsetHorizon, t);
            state.dirColor.lerpColors(new THREE.Color(0xfffae6), new THREE.Color(0xff5500), t);
            state.dirIntensity = THREE.MathUtils.lerp(5.0, 1.5, t);
            state.ambientIntensity = THREE.MathUtils.lerp(3.0, 1.8, t);
            state.starsVisibility = 0.0;
        } else if (progress < 330) {
            // Dusk: 300s to 330s
            t = (progress - 300) / (330 - 300);
            state.topColor.lerpColors(cSunsetZenith, cDuskZenith, t);
            state.bottomColor.lerpColors(cSunsetHorizon, cDuskHorizon, t);
            state.dirColor.lerpColors(new THREE.Color(0xff5500), new THREE.Color(0x90b0ff), t);
            state.dirIntensity = THREE.MathUtils.lerp(1.5, 0.8, t);
            state.ambientIntensity = THREE.MathUtils.lerp(1.8, 1.2, t);
            state.starsVisibility = t;
        } else if (progress < 390) {
            // Night: 330s to 390s
            t = (progress - 330) / (390 - 330);
            state.topColor.copy(cDuskZenith).lerp(cNightZenith, t);
            state.bottomColor.copy(cDuskHorizon).lerp(cNightHorizon, t);
            state.dirColor.setHex(0x90b0ff); // cool moonlight
            state.dirIntensity = 1.2;
            state.ambientIntensity = 1.4;
            state.starsVisibility = 1.0;
        } else {
            // Pre-Sunrise: 390s to 420s
            t = (progress - 390) / (420 - 390);
            state.topColor.lerpColors(cNightZenith, cDuskZenith, t);
            state.bottomColor.lerpColors(cNightHorizon, cDuskHorizon, t);
            state.dirColor.setHex(0x90b0ff);
            state.dirIntensity = THREE.MathUtils.lerp(1.2, 0.5, t);
            state.ambientIntensity = THREE.MathUtils.lerp(1.4, 1.0, t);
            state.starsVisibility = 1.0 - t * 0.5;
        }
        return state;
    }

    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.composer.setSize(window.innerWidth, window.innerHeight);
    }

    animate() {
        if (!this.isRunning) return;
        
        requestAnimationFrame(() => this.animate());

        try {

        const delta = Math.min(this.clock.getDelta(), 0.1);
        this.currentTime += delta;

        // Framerate Monitor (display only — no auto-downgrade; user controls quality)
        const currentFps = 1.0 / (delta || 0.015);
        if (!this.fpsAverage) this.fpsAverage = 60.0;
        this.fpsAverage = THREE.MathUtils.lerp(this.fpsAverage, currentFps, 0.03); // smooth average

        // Distance cull block groups to bypass render overhead
        const playerPosForCull = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.position : this.player.mesh.position;
        // playerPos is updated to account for driving vs. on-foot later in the loop,
        // but set it now so early code sections (police detection, pickups) have a valid reference.
        let playerPos = playerPosForCull;
        if (this.blockGroups) {
            const cullDistSq = 250.0 * 250.0;
            this.blockGroups.forEach(bg => {
                const dx = bg.userData.blockX - playerPosForCull.x;
                const dz = bg.userData.blockZ - playerPosForCull.z;
                bg.visible = (dx * dx + dz * dz < cullDistSq);
            });
        }

        // Toggle player home mansion roof visibility
        if (this.mansionRoof && playerPosForCull) {
            const dist = playerPosForCull.distanceTo(new THREE.Vector3(720, playerPosForCull.y, -160));
            if (dist < 14.0 && playerPosForCull.y < 5.0) {
                this.mansionRoof.visible = false;
            } else {
                this.mansionRoof.visible = true;
            }
        }

        // Toggle custom building roofs visibility
        if (this.interiors && playerPosForCull) {
            this.interiors.forEach(interior => {
                const box = new THREE.Box3().setFromCenterAndSize(interior.center, interior.size);
                if (box.containsPoint(playerPosForCull) && playerPosForCull.y < interior.center.y + interior.size.y / 2) {
                    interior.roof.visible = false;
                } else {
                    interior.roof.visible = true;
                }
            });
        }

        // Update sliding doors open/close animations
        if (this.interactiveDoors && playerPosForCull) {
            this.interactiveDoors.forEach(door => {
                const dist = playerPosForCull.distanceTo(door.triggerCenter);
                if (dist < door.triggerRadius) {
                    if (door.openProgress < 1.0) {
                        door.openProgress = Math.min(1.0, door.openProgress + delta * 3.5);
                        door.panelL.position.x = -1.25 - door.openXOffset * door.openProgress;
                        door.panelR.position.x = 1.25 + door.openXOffset * door.openProgress;
                    }
                } else {
                    if (door.openProgress > 0.0) {
                        door.openProgress = Math.max(0.0, door.openProgress - delta * 2.5);
                        door.panelL.position.x = -1.25 - door.openXOffset * door.openProgress;
                        door.panelR.position.x = 1.25 + door.openXOffset * door.openProgress;
                    }
                }
            });
        }


        // Animate water flow scrolling
        if (this.waterTex) {
            this.waterTex.offset.x += delta * 0.05;
            this.waterTex.offset.y += delta * 0.03;
        }

        // Animate blinking runway lights
        if (this.runwayLights && this.runwayLights.length > 0) {
            const blink = Math.floor(this.currentTime * 3.5) % 2 === 0;
            this.runwayLights.forEach((light, idx) => {
                if (idx % 2 === 0) {
                    light.visible = blink;
                } else {
                    light.visible = !blink;
                }
            });
        }

        // Animate spinning radar dish
        if (this.radarDishGroup) {
            this.radarDishGroup.rotation.y += delta * 2.0;
        }

        // Animate automatic airport gates
        if (this.airportGateLeft && this.airportGateRight && playerPosForCull) {
            const gatePos = new THREE.Vector3(-660, 1.5, 40);
            const dist = playerPosForCull.distanceTo(gatePos);
            const targetRot = dist < 15.0 ? Math.PI / 2 : 0;
            this.airportGateLeft.rotation.x = THREE.MathUtils.lerp(this.airportGateLeft.rotation.x, targetRot, 5 * delta);
            this.airportGateRight.rotation.x = THREE.MathUtils.lerp(this.airportGateRight.rotation.x, -targetRot, 5 * delta);
        }

        this.updateDynamicPopulation(delta);
        
        // Weather Ticker
        this.weatherTimer += delta;
        if (this.weatherTimer > this.weatherDuration) {
            this.weatherTimer = 0;
            if (this.currentWeather === 'sunset') {
                this.currentWeather = 'rain';
                console.log("[Weather] Setting condition: NEON RAIN");
            } else if (this.currentWeather === 'rain') {
                this.currentWeather = 'fog';
                console.log("[Weather] Setting condition: MYSTIC FOG");
                if (this.rainParticlesGroup) {
                    this.scene.remove(this.rainParticlesGroup);
                    this.rainParticlesGroup = null;
                }
            } else {
                this.currentWeather = 'sunset';
                console.log("[Weather] Setting condition: SUNSET CLEAR");
            }
            this.applyWeatherState();
        }

        if (this.currentWeather === 'rain') {
            this.updateRain(delta);
            this.updateRipples(delta);
        } else {
            if (this.rainParticlesGroup) {
                this.scene.remove(this.rainParticlesGroup);
                this.rainParticlesGroup = null;
            }
            this.updateRipples(delta);
        }

        // Proximity detection for wanted decay
        let nearPolice = false;
        if (this.wantedLevel > 0) {
            const allPoliceCops = this.enemies.filter(e => e.active && (e.isCop || e instanceof Drone));
            const allPoliceCars = this.ambientVehicles.filter(v => v.active && v.type === 'police');
            
            for (let cop of allPoliceCops) {
                if (cop.mesh.position.distanceTo(playerPos) < 150.0) {
                    nearPolice = true;
                    break;
                }
            }
            if (!nearPolice) {
                for (let cruiser of allPoliceCars) {
                    if (cruiser.mesh.position.distanceTo(playerPos) < 150.0) {
                        nearPolice = true;
                        break;
                    }
                }
            }
        }

        // Wanted level decay ticking (15s decay when out of sight / far from police)
        if (this.wantedLevel > 0) {
            if (!nearPolice) {
                this.wantedDecayTimer += delta;
                if (this.wantedDecayTimer > 15.0) {
                    this.wantedLevel--;
                    this.wantedDecayTimer = 0;
                    this.updateHUD();
                }
            } else {
                this.wantedDecayTimer = 0; // reset decay timer if spotted
            }
        } else {
            this.wantedDecayTimer = 0;
        }

        // Police spawn ticker
        if (this.wantedLevel > 0) {
            this.policeSpawnTimer += delta;
            const spawnDelay = this.wantedLevel === 3 ? 10.0 : (this.wantedLevel === 2 ? 15.0 : 20.0);
            if (this.policeSpawnTimer > spawnDelay) {
                this.policeSpawnTimer = 0;
                this.spawnPolice();
            }
        } else {
            this.policeSpawnTimer = 0;
        }

        // Play ambient siren sound when wanted
        if (this.wantedLevel > 0) {
            audio.playSirenSound();
        }

        // Lock police AI pathing to follow player with roadblocks and wanted level 1 arrest states
        this.ambientVehicles.forEach(v => {
            if (v.active && v.type === 'police') {
                const distToPlayer = v.mesh.position.distanceTo(playerPos);
                if (v.isRoadblockCop) {
                    if (distToPlayer < 45.0) {
                        v.isRoadblockCop = false;
                    } else {
                        v.waypoints = [];
                        v.velocity = 0;
                        v.steerAngle = 0;
                        return;
                    }
                }
                
                if (this.wantedLevel === 1) {
                    v.maxSpeed = 24;
                    if (distToPlayer < 9.0) {
                        v.waypoints = [];
                        v.velocity = Math.max(0, v.velocity - 20 * delta);
                        
                        if (!v.lastSpeechTime) v.lastSpeechTime = 0;
                        if (this.currentTime - v.lastSpeechTime > 2.0) {
                            v.lastSpeechTime = this.currentTime;
                            const speech = this.drivingState ? "PULL OVER AND EXIT!" : "FREEZE! HANDS UP!";
                            audio.playSpeechSound();
                            const promptEl = document.getElementById('interaction-prompt');
                            if (promptEl) {
                                promptEl.innerHTML = `<p style="color:#00ff55; font-weight:bold; font-size:18px;">POLICE: ${speech}</p>`;
                                promptEl.classList.remove('hidden');
                            }
                        }
                        
                        if (!v.arrestTimer) v.arrestTimer = 0;
                        v.arrestTimer += delta;
                        if (v.arrestTimer > 2.0) {
                            v.arrestTimer = 0;
                            this.triggerArrest();
                        }
                        return;
                    } else {
                        v.arrestTimer = 0;
                    }
                } else {
                    v.maxSpeed = 44;
                    v.arrestTimer = 0;
                    
                    if (distToPlayer < 12.0 && !this.drivingState) {
                        v.waypoints = [];
                        v.velocity = Math.max(0, v.velocity - 20 * delta);
                        
                        if (!v.spawnedFootCop) {
                            v.spawnedFootCop = true;
                            const copPos = v.mesh.position.clone().add(new THREE.Vector3(2, 0.5, 0).applyQuaternion(v.mesh.quaternion));
                            const cop = new Enemy(this.scene, copPos, 'normal');
                            cop.mesh.traverse(child => {
                                if (child.isMesh && child.material && child.material.color) {
                                    child.material.color.setHex(0x0022aa);
                                }
                            });
                            cop.speed = 6.5;
                            cop.isCop = true;
                            this.enemies.push(cop);
                        }
                        return;
                    }
                }
                
                v.waypoints = [playerPos.clone()];
                v.currentWaypoint = 0;
            }
        });

        // Clean up active roadblocks
        if (this.activeRoadblocks) {
            for (let i = this.activeRoadblocks.length - 1; i >= 0; i--) {
                const rb = this.activeRoadblocks[i];
                const dist = playerPos.distanceTo(rb.position);
                if (this.wantedLevel === 0 || dist > 220.0) {
                    rb.elements.forEach(el => {
                        if (el instanceof Vehicle) {
                            el.active = false;
                            this.scene.remove(el.mesh);
                        } else if (el instanceof THREE.Group || el instanceof THREE.Mesh) {
                            this.scene.remove(el);
                            if (this.baseColliders) {
                                const box = new THREE.Box3().setFromObject(el);
                                const index = this.baseColliders.findIndex(c => c.equals(box));
                                if (index !== -1) {
                                    this.baseColliders.splice(index, 1);
                                }
                            }
                        }
                    });
                    this.activeRoadblocks.splice(i, 1);
                }
            }
        }

        // Spin and check wanted star pickups
        if (this.wantedStarsList) {
            for (let i = this.wantedStarsList.length - 1; i >= 0; i--) {
                const star = this.wantedStarsList[i];
                star.rotation.y += delta * 3.0;
                if (playerPos.distanceTo(star.position) < 3.0) {
                    this.scene.remove(star);
                    this.wantedStarsList.splice(i, 1);
                    audio.playImpactSound();
                    if (this.wantedLevel > 0) {
                        this.wantedLevel--;
                        this.wantedDecayTimer = 0;
                        this.updateHUD();
                    }
                }
            }
        }

        // Spin and check money pickups
        if (this.moneyPickupsList) {
            for (let i = this.moneyPickupsList.length - 1; i >= 0; i--) {
                const pickup = this.moneyPickupsList[i];
                pickup.rotation.y += delta * 4.0;
                pickup.position.y = 0.5 + Math.sin(this.currentTime * 5 + i) * 0.15;
                if (playerPos.distanceTo(pickup.position) < 3.0) {
                    this.scene.remove(pickup);
                    const amount = pickup.userData.amount || 20;
                    this.money += amount;
                    localStorage.setItem('operation_sunshine_money', this.money.toString());
                    this.updateHUD();
                    this.moneyPickupsList.splice(i, 1);
                    audio.playImpactSound();
                }
            }
        }

        // Update Skyways
        this.updateSkyways(delta);

        // Update and check Sunshine Crystals collection
        if (this.sunshineCrystals) {
            for (let i = this.sunshineCrystals.length - 1; i >= 0; i--) {
                const crystal = this.sunshineCrystals[i];
                crystal.rotation.y += delta * 2.0;
                crystal.position.y = 1.2 + Math.sin(this.currentTime * 2.5 + i) * 0.15;
                
                if (playerPos.distanceTo(crystal.position) < 3.0) {
                    this.scene.remove(crystal);
                    this.sunshineCrystals.splice(i, 1);
                    
                    this.money += 250;
                    this.updateHUD();
                    
                    if (this.player) {
                        this.player.health = Math.min(this.player.maxHealth, this.player.health + 30);
                        ui.updateHealth(this.player.health, this.player.maxHealth);
                    }
                    
                    this.crystalsCollected = (this.crystalsCollected || 0) + 1;
                    const hudCry = document.getElementById('hud-crystals');
                    if (hudCry) {
                        hudCry.innerHTML = `☀️ ${this.crystalsCollected} / 15`;
                    }
                    
                    audio.playImpactSound();
                    console.log(`[Crystals] Collected! Total: ${this.crystalsCollected}`);
                    
                    if (this.crystalsCollected >= 15) {
                        this.isRunning = false;
                        document.exitPointerLock();
                        ui.triggerSecretEnding();
                    }
                }
            }
        }

        // Spin Ken's yellow marker ring
        if (this.missionGiverRing) {
            this.missionGiverRing.rotation.z += delta * 1.5;
        }
        
        // Spin 3D Objective Rings
        if (this.objectiveRings) {
            this.objectiveRings.forEach(ring => {
                ring.rotation.z += delta * 1.5;
            });
        }

        // Rotate and pulse the skyward neon beacon beams
        if (this.objectiveBeams) {
            this.objectiveBeams.forEach(beam => {
                beam.rotation.y += delta * 0.8;
                beam.material.opacity = 0.25 + Math.sin(this.currentTime * 3) * 0.1;
            });
        }

        // Side Job Ticking (Timers removed for side jobs to allow relaxed completion)
        if (this.sideJobActive) {
            const prompt = document.getElementById('interaction-prompt');
            
            if (this.sideJobType === 'taxi') {
                if (this.sideJobStage === 'pickup') {
                    this.setObjectiveMarker(this.passengerNPC.mesh.position);
                    const dist = playerPos.distanceTo(this.passengerNPC.mesh.position);
                    if (dist < 15.0) {
                        this.scene.remove(this.passengerNPC.mesh);
                        this.passengerNPC.active = false;
                        
                        const rx = Math.floor(Math.random() * 16) - 8;
                        const rz = Math.floor(Math.random() * 15) - 8;
                        this.taxiDest = new THREE.Vector3(rx * 80 + 40, 0.1, rz * 80 + 40);
                        this.setObjectiveMarker(this.taxiDest);
                        
                        this.sideJobStage = 'dropoff';
                        this.sideJobTimer = 45.0;
                        ui.updateMission("TAXI FARE", "Deliver the fare to the destination marker.");
                        audio.playImpactSound();
                    }
                } else if (this.sideJobStage === 'dropoff') {
                    const dist = playerPos.distanceTo(this.taxiDest);
                    if (dist < 15.0) {
                        this.sideJobActive = false;
                        this.money += 150;
                        this.updateHUD();
                        this.objectiveMarker = null;
                        ui.updateMission("TAXI JOB", "Completed! +$150. Press T to start another.");
                        audio.playImpactSound();
                        this.spawnMissionGiver();
                    }
                }
            } else if (this.sideJobType === 'vigilante') {
                if (this.criminalVehicle && this.criminalVehicle.active) {
                    this.setObjectiveMarker(this.criminalVehicle.mesh.position);
                    this.criminalVehicle.isThief = true;
                    this.criminalVehicle.maxSpeed = 38;
                } else {
                    this.sideJobActive = false;
                    this.money += 300;
                    this.updateHUD();
                    this.objectiveMarker = null;
                    ui.updateMission("VIGILANTE JOB", "Criminal eliminated! +$300. Press K for next hunt.");
                    audio.playImpactSound();
                    this.spawnMissionGiver();
                }
            } else if (this.sideJobType === 'paramedic') {
                if (this.sideJobStage === 'rescue') {
                    this.setObjectiveMarker(this.injuredNPC.mesh.position);
                    const dist = playerPos.distanceTo(this.injuredNPC.mesh.position);
                    if (dist < 15.0) {
                        this.scene.remove(this.injuredNPC.mesh);
                        this.injuredNPC.active = false;
                        
                        this.setObjectiveMarker(this.hospitalPos);
                        this.sideJobStage = 'hospital';
                        this.sideJobTimer = 50.0;
                        ui.updateMission("PARAMEDIC", "Drive patient to the Hospital ASAP!");
                        audio.playImpactSound();
                    }
                } else if (this.sideJobStage === 'hospital') {
                    const dist = playerPos.distanceTo(this.hospitalPos);
                    if (dist < 15.0) {
                        this.sideJobActive = false;
                        this.money += 200;
                        this.updateHUD();
                        this.objectiveMarker = null;
                        ui.updateMission("PARAMEDIC JOB", "Patient delivered! +$200. Press H to rescue another.");
                        audio.playImpactSound();
                        this.spawnMissionGiver();
                    }
                }
            }
        }

        // Day/Night Cycle calculations
        const cycleTime = 420; // 420 seconds total (5 min day = 300s, 2 min night = 120s)
        const cycleProgress = this.currentTime % cycleTime;
        const isNight = cycleProgress > 300;
        this.isNight = isNight;
        
        let angle;
        if (!isNight) {
            angle = (cycleProgress / 300) * Math.PI; // Day: 0 to PI
        } else {
            angle = Math.PI + ((cycleProgress - 300) / 120) * Math.PI; // Night: PI to 2*PI
        }
        
        const playerPosForOrbital = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.position : this.player.mesh.position;
        
        // Position Sun and Moon orbiting around player position
        if (this.sunMesh && this.moonMesh) {
            this.sunMesh.position.set(
                playerPosForOrbital.x + Math.cos(angle) * 400,
                Math.sin(angle) * 400,
                playerPosForOrbital.z + Math.sin(angle) * 200
            );
            this.moonMesh.position.set(
                playerPosForOrbital.x - Math.cos(angle) * 400,
                -Math.sin(angle) * 400,
                playerPosForOrbital.z - Math.sin(angle) * 200
            );
        }

        const skyState = this.getSkyState(cycleProgress, cycleTime);

        // Update procedural sky dome uniforms and position
        if (this.skyUniforms) {
            this.skyUniforms.topColor.value.copy(skyState.topColor);
            this.skyUniforms.bottomColor.value.copy(skyState.bottomColor);
            this.skyUniforms.starsVisibility.value = skyState.starsVisibility;
            this.skyUniforms.time.value = this.currentTime;
        }
        if (this.skyDome) {
            this.skyDome.position.copy(playerPosForOrbital);
        }

        if (this.dirLight && this.ambientLight) {
            this.dirLight.color.copy(skyState.dirColor);
            this.dirLight.position.copy(isNight ? this.moonMesh.position : this.sunMesh.position);
            
            let dirLightInt = skyState.dirIntensity;
            let ambientLightInt = skyState.ambientIntensity;
            
            // Set bloom settings dynamically
            if (this.bloomPass) {
                if (!isNight) {
                    this.bloomPass.threshold = this.currentWeather === 'rain' ? 0.4 : (this.currentWeather === 'fog' ? 0.3 : 0.8);
                    this.bloomPass.strength = this.currentWeather === 'rain' ? 1.0 : (this.currentWeather === 'fog' ? 1.2 : 0.7);
                } else {
                    this.bloomPass.threshold = 0.25;
                    this.bloomPass.strength = this.currentWeather === 'rain' ? 1.5 : (this.currentWeather === 'fog' ? 1.6 : 1.3);
                }
            }
            
            let skyColor = skyState.bottomColor.clone().lerp(skyState.topColor, 0.4);
            
            // Weather overrides
            if (this.currentWeather === 'rain') {
                skyColor.lerp(new THREE.Color(isNight ? 0x030308 : 0x151c28), 0.75);
                if (this.scene.fog) this.scene.fog.density = 0.006;
                dirLightInt *= 0.5;
                ambientLightInt *= 0.8;
            } else if (this.currentWeather === 'fog') {
                skyColor.lerp(new THREE.Color(isNight ? 0x020a10 : 0x0a141a), 0.85);
                if (this.scene.fog) this.scene.fog.density = 0.02;
                dirLightInt *= 0.3;
                ambientLightInt *= 0.6;
            } else {
                if (this.scene.fog) this.scene.fog.density = 0.002;
            }
            
            this.dirLight.intensity = dirLightInt;
            this.ambientLight.intensity = ambientLightInt;
            
            this.scene.background = skyColor;
            if (this.scene.fog) {
                this.scene.fog.color = skyColor;
            }
            this.renderer.setClearColor(skyColor);
            this.currentSkyColor = skyColor;
        }

        // Toggle Street Lamps based on Day/Night
        if (this.streetLamps) {
            this.streetLamps.forEach(lamp => {
                lamp.material.emissiveIntensity = isNight ? 3.0 : 0.0;
            });
        }

        // Dynamic Street Light PointLights (Light Pooling for performance and uniform limit safety)
        if (isNight && this.streetLampPositions && this.streetLightPool) {
            const playerPos = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.position : this.player.mesh.position;
            
            const maxDist = 150;
            const maxDistSq = maxDist * maxDist;
            const lampsWithDist = [];
            for (let i = 0; i < this.streetLampPositions.length; i++) {
                const pos = this.streetLampPositions[i];
                const dx = pos.x - playerPos.x;
                const dz = pos.z - playerPos.z;
                if (Math.abs(dx) < maxDist && Math.abs(dz) < maxDist) {
                    const distSq = dx * dx + dz * dz;
                    if (distSq < maxDistSq) {
                        lampsWithDist.push({ pos, distSq });
                    }
                }
            }
            
            lampsWithDist.sort((a, b) => a.distSq - b.distSq);
            
            const maxActiveLights = this.graphicsQuality === 'low' ? 4 : 12;
            for (let i = 0; i < this.streetLightPool.length; i++) {
                const pl = this.streetLightPool[i];
                if (i < maxActiveLights && i < lampsWithDist.length && lampsWithDist[i].distSq < 14400) { // within 120 units
                    pl.position.copy(lampsWithDist[i].pos);
                    pl.position.y -= 0.5; // place slightly below bulb
                    pl.intensity = 60.0; // bright glow underneath
                    pl.distance = 60.0;
                } else {
                    pl.intensity = 0.0;
                }
            }
        } else if (this.streetLightPool) {
            // Turn off all street lights during the day
            this.streetLightPool.forEach(pl => pl.intensity = 0.0);
        }

        // Update Traffic Lights cycle (Green -> Yellow -> Red)
        if (this.trafficLights && this.trafficLights.length > 0) {
            const timeCycle = Math.floor(this.currentTime / 4) % 3; // 4 seconds per color stage
            this.trafficLights.forEach(tl => {
                if (timeCycle === 0) {
                    // Green
                    tl.redLens.material.color.setHex(0x220000);
                    tl.yelLens.material.color.setHex(0x222200);
                    tl.grnLens.material.color.setHex(0x00ff00);
                } else if (timeCycle === 1) {
                    // Yellow
                    tl.redLens.material.color.setHex(0x220000);
                    tl.yelLens.material.color.setHex(0xffff00);
                    tl.grnLens.material.color.setHex(0x002200);
                } else {
                    // Red
                    tl.redLens.material.color.setHex(0xff0000);
                    tl.yelLens.material.color.setHex(0x222200);
                    tl.grnLens.material.color.setHex(0x002200);
                }
            });
        }

        let isDriving = false;
        let activeVehicle = null;
        
        // Find closest vehicle
        let closestVeh = null;
        let closestDist = 6;
        
        const allVehicles = [...this.vehicles, ...this.ambientVehicles];
        for(let v of allVehicles) {
            if (!v.active) continue;
            const d = this.player.mesh.position.distanceTo(v.mesh.position);
            if (d < closestDist) {
                closestDist = d;
                closestVeh = v;
            }
        }
        
        if (this.drivingState && this.playerVehicle) {
            closestVeh = this.playerVehicle;
        }

        const prompt = document.getElementById('interaction-prompt');
        let promptActive = false;

        if (closestVeh) {
            if (prompt) {
                if (this.drivingState) {
                    prompt.innerHTML = '<p>Press <kbd>E</kbd> to Exit Vehicle</p>';
                } else if (closestVeh.hasDriver) {
                    prompt.innerHTML = '<p>Press <kbd>E</kbd> to Jack Vehicle</p>';
                } else {
                    prompt.innerHTML = '<p>Press <kbd>E</kbd> to Enter Vehicle</p>';
                }
                prompt.classList.remove('hidden');
                promptActive = true;
            }
            
            if (this.input.keys.interact) {
                this.input.keys.interact = false;
                if (this.drivingState) {
                    // Exit
                    const isBike = this.playerVehicle.type === 'bike';
                    this.drivingState = false;
                    audio.stopEngineSound();
                    
                    // Clear waypoints and reset steering visual so it doesn't move or steer on its own
                    if (this.playerVehicle) {
                        this.playerVehicle.waypoints = [];
                        this.playerVehicle.steerAngle = 0;
                        this.playerVehicle.velocity = 0;
                        this.playerVehicle.wheels.forEach(w => w.rotation.y = 0);
                    }
                    
                    // Exit to driver's side door (left side) or side of bike
                    const exitPos = new THREE.Vector3(isBike ? -1.0 : -1.8, 1.0, 0).applyMatrix4(this.playerVehicle.mesh.matrixWorld);
                    this.player.mesh.position.copy(exitPos);
                    this.player.mesh.rotation.set(0, this.player.yaw, 0);
                    this.player.mesh.visible = true;
                    this.player.resetPose();
                    this.playerVehicle = null;
                } else {
                    if (closestVeh.hasDriver) {
                        this.jackVehicle(closestVeh);
                    } else {
                        // Enter
                        this.drivingState = true;
                        this.playerVehicle = closestVeh;
                        this.playerVehicle.waypoints = []; // clear any AI pathing
                        if (closestVeh.type === 'bike') {
                            this.player.mesh.visible = true;
                            closestVeh.removeDriver(); // remove ambient driver
                        } else {
                            this.player.mesh.visible = false;
                        }
                    }
                }
            }
        }

        if (this.drivingState && this.playerVehicle) {
            isDriving = true;
            activeVehicle = this.playerVehicle;
            if (activeVehicle.type === 'bike') {
                this.player.mesh.visible = true;
                this.player.setRidingPose(activeVehicle, delta);
            } else {
                this.player.mesh.visible = false;
            }
        } else {
            this.player.mesh.visible = true;
            if (this.drivingState === false) {
                 audio.stopEngineSound();
            }
        }

        // --- LANDMARKS TRIGGERS ---
        playerPos = isDriving ? activeVehicle.mesh.position : this.player.mesh.position;
        
        // Ken dialogue proximity check
        if (this.missionGiverMesh && !isDriving) {
            const distToKen = playerPos.distanceTo(this.missionGiverMesh.position);
            if (distToKen < 4.0 && !this.sideJobActive) {
                const screen = document.getElementById('dialogue-screen');
                if (screen && screen.classList.contains('hidden')) {
                    this.startMissionDialogue();
                }
            }
        }
        
        // Hospital Trigger
        if (this.hospitalPos && playerPos.distanceTo(this.hospitalPos) < 10) {
            if (!isDriving) {
                this.player.health = Math.min(this.player.maxHealth, this.player.health + 20 * delta);
                ui.updateHealth(this.player.health, this.player.maxHealth);
                if (prompt) {
                    prompt.innerHTML = "<p style='color:#00ffcc;'>HOSPITAL: Healing... (" + Math.round(this.player.health) + "%)</p>";
                    prompt.classList.remove('hidden');
                    promptActive = true;
                }
            } else {
                if (prompt) {
                    prompt.innerHTML = "<p>Exit vehicle to heal inside Hospital!</p>";
                    prompt.classList.remove('hidden');
                    promptActive = true;
                }
            }
        }
        
        // Garage Trigger
        if (this.garagePos && playerPos.distanceTo(this.garagePos) < 10) {
            if (isDriving) {
                if (activeVehicle.health < 100) {
                    activeVehicle.health = 100;
                    audio.playImpactSound(); // repair sound
                    
                    // Random paint color!
                    activeVehicle.mesh.traverse(child => {
                        if (child.isMesh && child.material && child.material.color && child !== activeVehicle.wheels[0]) {
                            if (child.material.color.getHex() !== 0x111111 && child.material.color.getHex() !== 0x888888) {
                                child.material.color.setHex(Math.random() * 0xffffff);
                            }
                        }
                    });
                }
                if (prompt) {
                    prompt.innerHTML = "<p style='color:#00fffc;'>GARAGE: Vehicle Repaired & Customized!</p>";
                    prompt.classList.remove('hidden');
                    promptActive = true;
                }
            } else {
                if (prompt) {
                    prompt.innerHTML = "<p>Drive a vehicle here to repair/repaint!</p>";
                    prompt.classList.remove('hidden');
                    promptActive = true;
                }
            }
        }
        
        // Restaurant Trigger
        if (this.restaurantPos && playerPos.distanceTo(this.restaurantPos) < 10) {
            if (!isDriving) {
                if (prompt) {
                    prompt.innerHTML = "<p>Press <kbd>E</kbd> to Eat Food (Heals +50)</p>";
                    prompt.classList.remove('hidden');
                    promptActive = true;
                }
                if (this.input.keys.interact) {
                    this.input.keys.interact = false;
                    this.player.health = Math.min(this.player.maxHealth, this.player.health + 50);
                    ui.updateHealth(this.player.health, this.player.maxHealth);
                    audio.playImpactSound(); // chew sound
                    if (prompt) {
                        prompt.innerHTML = "<p style='color:#ffcc00;'>Yum! Health +50</p>";
                        prompt.classList.remove('hidden');
                        promptActive = true;
                    }
                }
            }
        }
        
        // Office Trigger
        if (this.officePos && playerPos.distanceTo(this.officePos) < 10) {
            if (!isDriving) {
                if (prompt) {
                    prompt.innerHTML = "<p>Press <kbd>E</kbd> to Work/Hack Funds</p>";
                    prompt.classList.remove('hidden');
                    promptActive = true;
                }
                if (this.input.keys.interact) {
                    this.input.keys.interact = false;
                    audio.playShootSound(); // keyboard click
                    if (prompt) {
                        prompt.innerHTML = "<p style='color:#fc00ff;'>HACK SUCCESS! Hacked $500</p>";
                        prompt.classList.remove('hidden');
                        promptActive = true;
                    }
                }
            }
        }
        
        // Weapon Shop Trigger
        if (this.weaponShopPos && playerPos.distanceTo(this.weaponShopPos) < 5) {
            if (!isDriving) {
                if (prompt) {
                    prompt.innerHTML = "<p>Press <kbd>E</kbd> to Buy Weapon Upgrade (₹1500)</p>";
                    prompt.classList.remove('hidden');
                    promptActive = true;
                }
                if (this.input.keys.interact) {
                    this.input.keys.interact = false;
                    if (this.money >= 1500) {
                        this.money -= 1500;
                        this.player.shootCooldown = Math.max(0.04, this.player.shootCooldown * 0.75); // decrease cooldown
                        this.updateHUD();
                        audio.playImpactSound();
                        if (prompt) {
                            prompt.innerHTML = "<p style='color:#ff3300;'>WEAPON UPGRADED! Cooldown decreased.</p>";
                            prompt.classList.remove('hidden');
                            promptActive = true;
                        }
                    } else {
                        audio.playShootSound(); // error click
                        if (prompt) {
                            prompt.innerHTML = "<p style='color:#ff0033;'>Insufficient funds! Needs ₹1500.</p>";
                            prompt.classList.remove('hidden');
                            promptActive = true;
                        }
                    }
                }
            }
        }

        // East Clinic Trigger
        if (this.eastClinicPos && playerPos.distanceTo(this.eastClinicPos) < 6) {
            if (!isDriving) {
                this.player.health = Math.min(this.player.maxHealth, this.player.health + 20 * delta);
                ui.updateHealth(this.player.health, this.player.maxHealth);
                if (prompt) {
                    prompt.innerHTML = "<p style='color:#00ff88;'>CLINIC: Healing... (" + Math.round(this.player.health) + "%)</p>";
                    prompt.classList.remove('hidden');
                    promptActive = true;
                }
            } else {
                if (prompt) {
                    prompt.innerHTML = "<p>Exit vehicle to heal inside Clinic!</p>";
                    prompt.classList.remove('hidden');
                    promptActive = true;
                }
            }
        }

        // Wardrobes check for owned properties
        const nearWardrobe = this.isNearWardrobe();
        if (nearWardrobe && !isDriving) {
            if (prompt) {
                prompt.innerHTML = `<p style="color:#00ffff;">👕 Wardrobe<br>Press <kbd>C</kbd> to Customize Character</p>`;
                prompt.classList.remove('hidden');
                promptActive = true;
            }
        }
        
        // Properties Check
        if (this.properties) {
            for (let p of this.properties) {
                const dist = playerPos.distanceTo(new THREE.Vector3(p.x, playerPos.y, p.z));
                if (dist < 8.0) {
                    if (p.owned) {
                        // Display owned mansion interaction
                        if (prompt) {
                            if (p.isHome) {
                                prompt.innerHTML = `<p style="color:#00ff66;">🏠 Owned Home Mansion<br>Press <kbd>E</kbd> to Sleep/Save</p>`;
                            } else {
                                prompt.innerHTML = `<p style="color:#00ff66;">🏠 Owned Property: ${p.name}<br>Press <kbd>E</kbd> to Sleep/Save</p>`;
                            }
                            prompt.classList.remove('hidden');
                            promptActive = true;
                        }
                        if (this.input.keys.interact && !isDriving) {
                            this.input.keys.interact = false;
                            
                            // Advance clock by 8 hours
                            this.currentTime += 140; 
                            
                            // Fully heal player
                            this.player.health = this.player.maxHealth;
                            ui.updateHealth(this.player.health, this.player.maxHealth);
                            
                            // Clear wanted level instantly
                            this.wantedLevel = 0;
                            this.wantedDecayTimer = 0;
                            this.updateHUD();
                            
                            // Save game state to localStorage
                            localStorage.setItem('operation_sunshine_money', this.money.toString());
                            this.properties.forEach(prop => {
                                if (prop.id !== 'player_home') {
                                    localStorage.setItem('property_' + prop.id, prop.owned ? 'true' : 'false');
                                }
                            });
                            
                            // Play sound / toast
                            audio.playImpactSound();
                            if (prompt) {
                                prompt.innerHTML = `<p style="color:#ffd700;">Progress Saved! Slept for 8 hours.</p>`;
                                prompt.classList.remove('hidden');
                                promptActive = true;
                            }
                        }
                    } else {
                        // Display buyable property interaction
                        if (prompt) {
                            prompt.innerHTML = `<p style="color:#ffd700;">Purchase Mansion: ${p.name}<br>Cost: ₹${p.price}<br>Press <kbd>E</kbd> to Buy</p>`;
                            prompt.classList.remove('hidden');
                            promptActive = true;
                        }
                        if (this.input.keys.interact) {
                            this.input.keys.interact = false;
                            if (this.money >= p.price) {
                                this.money -= p.price;
                                p.owned = true;
                                localStorage.setItem('property_' + p.id, 'true');
                                localStorage.setItem('operation_sunshine_money', this.money.toString());
                                this.updateHUD();
                                audio.playImpactSound();
                                if (prompt) {
                                    prompt.innerHTML = `<p style="color:#00ff66;">Mansion Purchased successfully!</p>`;
                                    prompt.classList.remove('hidden');
                                    promptActive = true;
                                }
                            } else {
                                audio.playShootSound(); // error click
                                if (prompt) {
                                    prompt.innerHTML = `<p style="color:#ff0033;">Insufficient Money! (Needs ₹${p.price})</p>`;
                                    prompt.classList.remove('hidden');
                                    promptActive = true;
                                }
                            }
                        }
                    }
                }
            }
        }
        if (!promptActive && prompt && prompt.innerHTML.indexOf("Press") === -1 && prompt.innerHTML.indexOf("Enter") === -1 && prompt.innerHTML.indexOf("Exit") === -1 && prompt.innerHTML.indexOf("Jack") === -1) {
            prompt.classList.add('hidden');
        } else if (!promptActive && prompt && !closestVeh) {
            prompt.classList.add('hidden');
        }

        if (!isDriving) {
            const nearColliders = this.getCollidersNear(this.player.mesh.position, 15).concat(this.colliders);
            this.player.update(delta, this.input, nearColliders, this.enemies, this);
        }
        
        // Clean up inactive enemies from scene and list
        this.enemies = this.enemies.filter(e => {
            if (!e.active) {
                if (e.mesh) this.scene.remove(e.mesh);
                return false;
            }
            return true;
        });
        this.enemies.forEach(e => {
            const distSq = e.mesh.position.distanceToSquared(playerPos);
            if (distSq < 90000) { // within 300 units
                e.update(delta, this.player, this);
            }
        });
        
        // Clean up inactive pedestrians
        this.pedestrians = this.pedestrians.filter(p => {
            return p.active;
        });

        if (!this.frameTick) this.frameTick = 0;
        this.frameTick++;

        this.pedestrians.forEach(p => {
            const distSq = p.mesh.position.distanceToSquared(playerPos);
            const dist = Math.sqrt(distSq);
            
            if (distSq < 25600) { // within 160m
                p.mesh.visible = true;
                
                if (p.setLOD) {
                    p.setLOD(dist > 50);
                }
                
                if (distSq < 1600) { // < 40m
                    p.update(delta, this);
                } else if (distSq < 10000) { // 40m - 100m
                    if (this.frameTick % 2 === 0) p.update(delta, this);
                } else { // 100m - 160m
                    if (this.frameTick % 4 === 0) p.update(delta, this);
                }
            } else {
                p.mesh.visible = false;
            }
        });
        
        allVehicles.forEach(v => {
            const isPlayerVeh = (v === activeVehicle);
            if (isPlayerVeh) {
                v.update(delta, this.player, this.input, isPlayerVeh, this);
            } else {
                const distSq = v.mesh.position.distanceToSquared(playerPos);
                const dist = Math.sqrt(distSq);
                
                if (distSq < 40000) { // within 200m
                    v.mesh.visible = true;
                    
                    if (v.updateLOD) {
                        v.updateLOD(dist > 70);
                    }
                    
                    if (distSq < 2500) { // < 50m
                        v.update(delta, this.player, this.input, isPlayerVeh, this);
                    } else if (distSq < 14400) { // 50m - 120m
                        if (this.frameTick % 2 === 0) v.update(delta, this.player, this.input, isPlayerVeh, this);
                    } else { // 120m - 200m
                        if (this.frameTick % 4 === 0) v.update(delta, this.player, this.input, isPlayerVeh, this);
                    }
                } else {
                    v.mesh.visible = false;
                }
            }
        });

        // Animate mission markers if present
        if (this.cargoMarker) {
            this.cargoMarker.traverse(child => {
                if (child.userData && typeof child.userData.animate === 'function') {
                    child.userData.animate(this.currentTime, delta);
                }
            });
        }
        if (this.vaultMarker) {
            this.vaultMarker.traverse(child => {
                if (child.userData && typeof child.userData.animate === 'function') {
                    child.userData.animate(this.currentTime, delta);
                }
            });
        }

        // Update particle effects
        if (this.particlesList) {
            this.particlesList = this.particlesList.filter(p => p.update(delta));
        }

        // Animate Ocean waves
        if (this.oceanMeshes) {
            this.oceanMeshes.forEach(ocean => {
                ocean.position.y = 0.5 + Math.sin(this.currentTime * 1.2 + ocean.position.x * 0.02) * 0.25;
            });
        }

        // Ocean drowning logic
        const currentPos = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.position : this.player.mesh.position;
        if (this.isPositionInOcean(currentPos)) {
            // Check if player is on the bridge (x = 640, road center is at z = 40, width = 80, length = 20)
            let onBridge = false;
            if (Math.abs(currentPos.x - 640) < 40 && Math.abs(currentPos.z - 40) < 10 && currentPos.y > 0.1) {
                onBridge = true;
            }
            
            if (!onBridge) {
                // In the water! Player drowns
                if (this.drivingState && this.playerVehicle) {
                    this.playerVehicle.takeDamage(100 * delta); // destroy vehicle in water
                }
                this.player.takeDamage(40 * delta); // drown player quickly (2.5 seconds to die)
                
                // Add splash particle effect
                if (Math.random() > 0.7) {
                    const p = new Particle(this.scene, currentPos.clone().add(new THREE.Vector3((Math.random()-0.5)*2, 0.5, (Math.random()-0.5)*2)), 0x00aaff, 10, 4);
                    this.particlesList.push(p);
                }
                
                // If they are on foot, make them sink into the ocean!
                if (!this.drivingState) {
                    this.player.mesh.position.y = Math.max(-2.0, this.player.mesh.position.y - 4.0 * delta);
                }
            }
        }
        
        if (this.currentMissionData && this.player.health > 0) {
            if (this.currentMissionData.check(this, delta)) {
                this.showMissionComplete();
            }
        }
        
        if (this.player.health <= 0) {
            this.triggerHospitalRespawn();
        }

        // Ambient horn sounds from nearby traffic
        if (!this.hornTimer) this.hornTimer = 4 + Math.random() * 6;
        this.hornTimer -= delta;
        if (this.hornTimer <= 0) {
            this.hornTimer = 5 + Math.random() * 10;
            // Only honk if there are ambient vehicles nearby
            const nearVehicles = this.ambientVehicles.filter(v => v.active && v.mesh.position.distanceTo(playerPos) < 70);
            if (nearVehicles.length > 0 && Math.random() < 0.6) {
                audio.playHornSound();
            }
        }
        
        // Player footstep audio (on-foot walk cycle)
        if (!this.drivingState && this.player) {
            const playerSpeed = this.player.velocity ? this.player.velocity.length() : 0;
            if (playerSpeed > 0.5) {
                if (!this.footstepTimer) this.footstepTimer = 0;
                this.footstepTimer -= delta;
                const stepRate = this.player.isSprinting ? 0.25 : 0.38;
                if (this.footstepTimer <= 0) {
                    this.footstepTimer = stepRate;
                    audio.playFootstepSound();
                }
            }
        }
        
        // Live vehicle health HUD refresh while driving
        if (this.drivingState && this.playerVehicle) {
            const pct = Math.max(0, Math.min(100, (this.playerVehicle.health / this.playerVehicle.maxHealth) * 100));
            const fill = document.getElementById('hud-veh-fill');
            const pctEl = document.getElementById('hud-veh-pct');
            if (fill) {
                fill.style.width = `${pct}%`;
                fill.style.background = pct > 60 ? '#00fffc' : pct > 25 ? '#ffaa00' : '#ff3300';
            }
            if (pctEl) pctEl.textContent = `${Math.round(pct)}%`;
        }

        // Live speedometer display
        const speedEl = document.getElementById('hud-speed-indicator');
        if (speedEl) {
            if (this.drivingState && this.playerVehicle) {
                const speedMs = Math.abs(this.playerVehicle.velocity || 0);
                const speedKmh = Math.round(speedMs * 3.6);
                speedEl.textContent = `${speedKmh} km/h`;
                speedEl.style.opacity = '1';
            } else {
                speedEl.style.opacity = '0';
            }
        }

        // Speed Lines overlay update
        this.updateSpeedLines(delta);

        // Render Main Scene with Bloom
        this.composer.render();

        // Render Minimap
        this.renderMinimap();

        } catch(err) {
            console.error('[Animate] Frame error:', err);
        }
    }

    jackVehicle(vehicle) {
        this.isRunning = false;
        
        // Approach door animation spot
        const doorPos = new THREE.Vector3(-1.6, 1.0, 0).applyMatrix4(vehicle.mesh.matrixWorld);
        this.player.mesh.position.copy(doorPos);
        this.player.mesh.lookAt(vehicle.mesh.position);
        
        // Eject driver
        vehicle.removeDriver();
        
        // Spawn driver NPC physical body tumbling away
        const ejectPos = new THREE.Vector3(-1.8, 0.5, 0).applyMatrix4(vehicle.mesh.matrixWorld);
        const ejectedNPC = new Pedestrian(this.scene, ejectPos);
        ejectedNPC.targetDirection = new THREE.Vector3(-2.0, 0, (Math.random()-0.5)*2.0).applyQuaternion(vehicle.mesh.quaternion).normalize();
        ejectedNPC.speed = 10.0;
        this.pedestrians.push(ejectedNPC);
        
        audio.playImpactSound();
        
        // Crime trigger: Jacking a vehicle adds 1 wanted star
        this.addWantedLevel(1);
        
        setTimeout(() => {
            this.isRunning = true;
            this.drivingState = true;
            this.playerVehicle = vehicle;
            this.playerVehicle.waypoints = []; // clear waypoints!
            this.player.mesh.visible = false;
            
            // Make driver run away in panic
            ejectedNPC.speed = 5.0;
            ejectedNPC.changeDirTimer = 8.0;
            
            this.animate(); // Resume animation loop
        }, 600);
    }

    renderMinimap() {
        // Sync minimap camera with player
        const targetPos = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.position : this.player.mesh.position;
        this.minimapCamera.position.set(targetPos.x, 200, targetPos.z);
        
        // Render minimap (without bloom for clarity)
        // Ensure background is transparent for UI
        this.scene.background = null; 
        this.scene.fog.density = 0; // hide fog in minimap
        
        // Briefly hide massive floor so minimap sees roads
        const oldFloorVis = this.floor.visible;
        this.floor.visible = false;
        
        this.minimapRenderer.render(this.scene, this.minimapCamera);
        
        // Restore
        this.scene.background = this.currentSkyColor || new THREE.Color(0x87CEEB);
        this.scene.fog.density = 0.002;
        this.floor.visible = oldFloorVis;

        // Update CSS Minimap Markers
        if (this.minimapMarkersList) {
            this.minimapMarkersList.forEach(m => m.remove());
        }
        this.minimapMarkersList = [];

        if (this.objectiveMarkers && this.objectiveMarkers.length > 0) {
            this.objectiveMarkers.forEach(markerPos => {
                const el = document.createElement('div');
                el.classList.add('minimap-marker');
                this.minimapContainer.appendChild(el);
                this.minimapMarkersList.push(el);

                // Dynamically set marker color
                if (this.currentMissionData || this.sideJobActive) {
                    el.style.color = '#ff0055'; // mission red
                    el.style.background = '#ff0055';
                } else {
                    el.style.color = '#ffcc00'; // Ken gold
                    el.style.background = '#ffcc00';
                }

                const mapRadius = 100;
                const camSize = 80;
                
                const dx = markerPos.x - targetPos.x;
                const dz = markerPos.z - targetPos.z;
                
                let screenX = (dx / camSize) * mapRadius;
                let screenY = (dz / camSize) * mapRadius;
                
                const dist = Math.sqrt(screenX*screenX + screenY*screenY);
                if (dist > mapRadius - 8) {
                    const scale = (mapRadius - 8) / dist;
                    screenX *= scale;
                    screenY *= scale;
                }
                
                el.style.left = `${mapRadius + screenX}px`;
                el.style.top = `${mapRadius + screenY}px`;
                el.style.display = 'block';
            });
        }

        // Render property markers on minimap
        if (this.properties) {
            const mapRadius = 100;
            const camSize = 80;
            this.properties.forEach(p => {
                const el = document.createElement('div');
                el.classList.add('minimap-property-marker');
                if (p.owned) {
                    el.classList.add('owned');
                } else {
                    el.classList.add('for-sale');
                }
                this.minimapContainer.appendChild(el);
                this.minimapMarkersList.push(el);

                const dx = p.x - targetPos.x;
                const dz = p.z - targetPos.z;
                
                let screenX = (dx / camSize) * mapRadius;
                let screenY = (dz / camSize) * mapRadius;
                
                const dist = Math.sqrt(screenX*screenX + screenY*screenY);
                if (dist > mapRadius - 6) {
                    const scale = (mapRadius - 6) / dist;
                    screenX *= scale;
                    screenY *= scale;
                }
                
                el.style.left = `${mapRadius + screenX}px`;
                el.style.top = `${mapRadius + screenY}px`;
                el.style.display = 'block';
            });
        }

        // Update Dynamic Minimap Labels
        if (!this.minimapLabels) {
            this.minimapLabels = [];
            const landmarks = [
                { name: "Ken's Place", x: 76, z: -176 },
                { name: "Plaza Mall", x: 80, z: 160 },
                { name: "Hospital", x: 0, z: 160 },
                { name: "Garage", x: 160, z: 0 },
                { name: "Diner", x: -80, z: 80 },
                { name: "Office", x: 80, z: -160 },
                { name: "Hangar", x: -720, z: -80 },
                { name: "Safehouse", x: 720, z: 0 }
            ];
            landmarks.forEach(lm => {
                const el = document.createElement('div');
                el.classList.add('minimap-label');
                el.textContent = lm.name;
                this.minimapContainer.appendChild(el);
                this.minimapLabels.push({ el, x: lm.x, z: lm.z });
            });
        }

        const mapRadius = 100;
        const camSize = 80;
        this.minimapLabels.forEach(lm => {
            const dx = lm.x - targetPos.x;
            const dz = lm.z - targetPos.z;
            const dist = Math.sqrt(dx*dx + dz*dz);
            if (dist < camSize) {
                lm.el.style.display = 'block';
                const screenX = (dx / camSize) * mapRadius;
                const screenY = (dz / camSize) * mapRadius;
                lm.el.style.left = `${mapRadius + screenX}px`;
                lm.el.style.top = `${mapRadius + screenY}px`;
            } else {
                lm.el.style.display = 'none';
            }
        });
        
        // Update Player Arrow Rotation
        const yaw = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.rotation.y : this.player.yaw;
        // The minimap orthographic camera looks down -Z. 
        // Rotation in Three.js around Y axis maps directly to 2D CSS rotation.
        // We add Math.PI to fix CSS border triangle pointing up vs Three.js forward being -Z
        this.minimapPlayer.style.transform = `rotate(${-(yaw + Math.PI)}rad)`;
    }

    updateDynamicPopulation(delta) {
        if (!this.player) return;
        
        if (!this.populationTimer) this.populationTimer = 0;
        this.populationTimer += delta;
        if (this.populationTimer < 1.5) return; // run every 1.5s
        this.populationTimer = 0;

        const playerPos = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.position : this.player.mesh.position;
        const totalSize = 80;
        const roadWidth = 20;
        const blockSize = 60;
        
        // Dynamic limits based on quality settings
        const maxPeds = this.graphicsQuality === 'low' ? 25 : 85;
        const maxCars = this.graphicsQuality === 'low' ? 12 : 40;
        
        // 1. Despawn distant pedestrians (mark inactive and hide, don't remove from scene)
        for (let i = this.pedestrians.length - 1; i >= 0; i--) {
            const p = this.pedestrians[i];
            if (p === this.passengerNPC || p === this.injuredNPC || p === this.dealerNPC) continue;
            
            const dist = p.mesh.position.distanceTo(playerPos);
            if (dist > 180.0) {
                p.mesh.visible = false;
                p.active = false;
                this.pedestrians.splice(i, 1);
            }
        }

        // 2. Despawn distant vehicles (mark inactive and hide, don't remove from scene)
        for (let i = this.ambientVehicles.length - 1; i >= 0; i--) {
            const v = this.ambientVehicles[i];
            if (v === this.playerVehicle || v === this.targetVehicle || v === this.criminalVehicle || v === this.vipVehicle) continue;
            
            const dist = v.mesh.position.distanceTo(playerPos);
            if (dist > 200.0) {
                v.mesh.visible = false;
                if (v.leftHeadlight) { v.mesh.remove(v.leftHeadlight); v.leftHeadlight = null; }
                if (v.rightHeadlight) { v.mesh.remove(v.rightHeadlight); v.rightHeadlight = null; }
                if (v.headlight) { v.mesh.remove(v.headlight); v.headlight = null; }
                v.active = false;
                this.ambientVehicles.splice(i, 1);
            }
        }

        // Initialize pools if they don't exist
        if (!this.pedestrianPool) this.pedestrianPool = [];
        if (!this.vehiclePool) this.vehiclePool = {};

        // 3. Spawn/Recycle pedestrians near player
        if (this.pedestrians.length < maxPeds) {
            const spawnCount = Math.min(8, maxPeds - this.pedestrians.length);
            for (let i = 0; i < spawnCount; i++) {
                const angle = Math.random() * Math.PI * 2;
                const dist = 75 + Math.random() * 50; // 75m to 125m away
                const spawnPos = new THREE.Vector3(
                    playerPos.x + Math.cos(angle) * dist,
                    0.1,
                    playerPos.z + Math.sin(angle) * dist
                );
                
                if (!this.isPositionInOcean(spawnPos)) {
                    // Spawn near block curbs / sidewalk activity
                    const snapX = Math.round((spawnPos.x - 40) / totalSize) * totalSize + 40;
                    const snapZ = Math.round((spawnPos.z - 40) / totalSize) * totalSize + 40;
                    const side = Math.random() > 0.5 ? 29 : -29;
                    const finalPos = Math.random() > 0.5 
                        ? new THREE.Vector3(snapX + side, 0.1, snapZ + (Math.random()-0.5)*blockSize)
                        : new THREE.Vector3(snapX + (Math.random()-0.5)*blockSize, 0.1, snapZ + side);
                    
                    if (!this.isPositionInOcean(finalPos)) {
                        let p = this.pedestrianPool.find(item => !item.active);
                        if (!p) {
                            p = new Pedestrian(this.scene, finalPos);
                            this.pedestrianPool.push(p);
                        } else {
                            p.mesh.position.copy(finalPos);
                            p.active = true;
                            p.mesh.visible = true;
                            p.isPanicked = false;
                            p.speed = 1.5 + Math.random();
                            p.targetDirection.set(Math.random() > 0.5 ? 1 : -1, 0, Math.random() > 0.5 ? 1 : -1).normalize();
                            p.changeDirTimer = Math.random() * 5 + 3;
                            if (p.bubble) {
                                p.mesh.remove(p.bubble);
                                p.bubble = null;
                            }
                        }
                        this.pedestrians.push(p);
                    }
                }
            }
        }

        // 4. Spawn/Recycle vehicles near player
        if (this.ambientVehicles.length < maxCars) {
            const spawnCount = Math.min(4, maxCars - this.ambientVehicles.length);
            for (let i = 0; i < spawnCount; i++) {
                const angle = Math.random() * Math.PI * 2;
                const dist = 85 + Math.random() * 55; // 85m to 140m away
                const spawnPos = new THREE.Vector3(
                    playerPos.x + Math.cos(angle) * dist,
                    0.0,
                    playerPos.z + Math.sin(angle) * dist
                );

                // Snap to nearest intersection
                const snapX = Math.round((spawnPos.x - 40) / totalSize) * totalSize + 40;
                const snapZ = Math.round((spawnPos.z - 40) / totalSize) * totalSize + 40;

                // Pick a travel direction (H=East/West, V=North/South) and a sign (+1/-1)
                const roadType = Math.random() > 0.5 ? 'H' : 'V';
                const dirSign  = Math.random() > 0.5 ? 1 : -1;

                // Place vehicle in the correct lane (5 units offset from center line)
                // Rotations: East=-π/2, West=π/2, South=π, North=0
                // (because vehicle forward = (0,0,-1).applyQuaternion(q))
                let finalPos, spawnRotY, travelDirH, travelDirSign, laneCoord;
                if (roadType === 'H') {
                    // East(+1) or West(-1) — lane offset in Z
                    const laneZ = snapZ + (dirSign > 0 ? 5 : -5);
                    finalPos      = new THREE.Vector3(spawnPos.x, 0.0, laneZ);
                    spawnRotY     = dirSign > 0 ? -Math.PI / 2 : Math.PI / 2; // East=-π/2, West=π/2
                    travelDirH    = true;
                    travelDirSign = dirSign;
                    laneCoord     = laneZ;
                } else {
                    // South(+1) or North(-1) — lane offset in X
                    const laneX = snapX + (dirSign > 0 ? -5 : 5);
                    finalPos      = new THREE.Vector3(laneX, 0.0, spawnPos.z);
                    spawnRotY     = dirSign > 0 ? Math.PI : 0;                // South=π, North=0
                    travelDirH    = false;
                    travelDirSign = dirSign;
                    laneCoord     = laneX;
                }

                if (!this.isPositionInOcean(finalPos)) {
                    const types = ['car', 'sports', 'suv', 'truck', 'bike', 'taxi'];
                    const randType = types[Math.floor(Math.random() * types.length)];

                    if (!this.vehiclePool[randType]) this.vehiclePool[randType] = [];

                    let v = this.vehiclePool[randType].find(item => !item.active);

                    // Helper to initialise direction/lane state on both new and recycled vehicles
                    const initVehicle = (veh) => {
                        veh.mesh.position.copy(finalPos);
                        veh.active        = true;
                        veh.mesh.visible  = true;
                        veh.velocity      = 0;
                        veh.steerAngle    = 0;
                        veh.health        = veh.maxHealth || 100;
                        veh.mesh.rotation.y = spawnRotY;
                        veh.waypoints         = [];
                        veh.currentWaypoint   = 0;
                        veh.aiState           = 'GO';
                        veh.travelDirH        = travelDirH;
                        veh.travelDirSign     = travelDirSign;
                        veh.laneCoord         = laneCoord;
                    };

                    if (!v) {
                        v = new Vehicle(this.scene, finalPos, false, randType);
                        this.vehiclePool[randType].push(v);
                        initVehicle(v);
                        v.spawnDriver();
                    } else {
                        initVehicle(v);
                        v.spawnDriver();
                    }
                    this.ambientVehicles.push(v);
                }
            }
        }
    }
    
    triggerHospitalRespawn() {
        if (this.isRespawning) return;
        this.isRespawning = true;
        
        // Stop player controls and lock state
        this.isRunning = false;
        document.exitPointerLock();
        
        // Deduct ₹100 from player cash (clamped to 0) and save to localStorage
        this.money = Math.max(0, this.money - 100);
        localStorage.setItem('operation_sunshine_money', this.money.toString());
        this.updateHUD();
        
        // Show "#death-overlay" with Wasted and hospital bill details
        const deathOverlay = document.getElementById('death-overlay');
        const billEl = document.getElementById('death-bill');
        if (billEl) {
            billEl.textContent = "Hospital Bill: ₹100";
        }
        if (deathOverlay) {
            deathOverlay.classList.remove('hidden');
            deathOverlay.style.opacity = 1.0;
        }
        
        // Play wasted audio if possible
        audio.playImpactSound();
        
        // Wait 3.5 seconds
        setTimeout(() => {
            // Teleport player to hospital front entrance at (0, 1, 140)
            if (this.drivingState && this.playerVehicle) {
                // Exit vehicle first
                this.drivingState = false;
                audio.stopEngineSound();
                this.playerVehicle.waypoints = [];
                this.playerVehicle.steerAngle = 0;
                this.playerVehicle.velocity = 0;
                this.playerVehicle.wheels.forEach(w => w.rotation.y = 0);
                this.player.mesh.visible = true;
                this.player.resetPose();
                
                // Teleport vehicle near hospital too
                this.playerVehicle.mesh.position.set(6, 1.0, 140);
                this.playerVehicle = null;
            }
            
            this.player.mesh.position.set(0, 1.0, 140);
            this.player.yaw = Math.PI; // Look South (facing the street)
            this.player.velocity.set(0, 0, 0);
            
            // Restore player health to 100%
            this.player.health = this.player.maxHealth;
            ui.updateHealth(this.player.health, this.player.maxHealth);
            
            // Fade screen back to gameplay
            if (deathOverlay) {
                deathOverlay.style.opacity = 0.0;
                setTimeout(() => {
                    deathOverlay.classList.add('hidden');
                }, 1500);
            }
            
            // Resume game
            this.isRunning = true;
            this.isRespawning = false;
            this.clock.getDelta(); // reset clock delta to prevent jump
            this.animate();
        }, 3500);
    }

    triggerArrest() {
        if (this.isRespawning) return;
        this.isRespawning = true;
        
        this.isRunning = false;
        document.exitPointerLock();
        
        this.money = Math.max(0, this.money - 100);
        localStorage.setItem('operation_sunshine_money', this.money.toString());
        this.updateHUD();
        
        const deathOverlay = document.getElementById('death-overlay');
        const deathTitle = document.getElementById('death-title');
        const billEl = document.getElementById('death-bill');
        if (deathTitle) {
            deathTitle.textContent = "BUSTED";
            deathTitle.setAttribute('data-text', "BUSTED");
            deathTitle.style.color = "#00fffc";
            deathTitle.style.textShadow = "0 0 20px #00fffc";
        }
        if (billEl) {
            billEl.textContent = "Bail Fee: ₹100";
        }
        if (deathOverlay) {
            deathOverlay.classList.remove('hidden');
            deathOverlay.style.opacity = 1.0;
        }
        
        audio.playImpactSound();
        
        setTimeout(() => {
            if (this.drivingState && this.playerVehicle) {
                this.drivingState = false;
                audio.stopEngineSound();
                this.playerVehicle.waypoints = [];
                this.playerVehicle.steerAngle = 0;
                this.playerVehicle.velocity = 0;
                this.playerVehicle.wheels.forEach(w => w.rotation.y = 0);
                this.player.mesh.visible = true;
                this.player.resetPose();
                
                this.playerVehicle.mesh.position.set(86, 1.0, -56);
                this.playerVehicle = null;
            }
            
            this.player.mesh.position.set(80, 1.0, -56);
            this.player.yaw = Math.PI;
            this.player.velocity.set(0, 0, 0);
            
            this.wantedLevel = 0;
            this.wantedDecayTimer = 0;
            
            this.player.health = this.player.maxHealth;
            ui.updateHealth(this.player.health, this.player.maxHealth);
            
            if (deathOverlay) {
                deathOverlay.style.opacity = 0.0;
                setTimeout(() => {
                    deathOverlay.classList.add('hidden');
                    if (deathTitle) {
                        deathTitle.textContent = "WASTED";
                        deathTitle.setAttribute('data-text', "WASTED");
                        deathTitle.style.color = "#ff0055";
                        deathTitle.style.textShadow = "0 0 20px #ff0055";
                    }
                }, 1500);
            }
            
            this.isRunning = true;
            this.isRespawning = false;
            this.clock.getDelta();
            this.animate();
        }, 3500);
    }

    showMissionComplete() {
        this.isRunning = false;
        document.exitPointerLock();
        ui.showMissionComplete();
    }
    
    showMissionFailed() {
        this.isRunning = false;
        document.exitPointerLock();
        ui.showMissionFailed();
    }

    buildInteractiveDoors(x, z, rotationY) {
        const doorGroup = new THREE.Group();
        doorGroup.position.set(x, 1.6, z);
        doorGroup.rotation.y = rotationY;
        this.scene.add(doorGroup);

        const glassMat = new THREE.MeshStandardMaterial({ color: 0x00fffc, transparent: true, opacity: 0.4, roughness: 0.1 });
        const frameMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.8 });

        // Left panel
        const panelL = new THREE.Group();
        panelL.position.set(-1.25, 0, 0);
        const glassL = new THREE.Mesh(new THREE.BoxGeometry(2.3, 3.0, 0.1), glassMat);
        const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.2, 0.2), frameMat);
        frameL.position.x = -1.15;
        panelL.add(glassL);
        panelL.add(frameL);
        doorGroup.add(panelL);

        // Right panel
        const panelR = new THREE.Group();
        panelR.position.set(1.25, 0, 0);
        const glassR = new THREE.Mesh(new THREE.BoxGeometry(2.3, 3.0, 0.1), glassMat);
        const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.2, 0.2), frameMat);
        frameR.position.x = 1.15;
        panelR.add(glassR);
        panelR.add(frameR);
        doorGroup.add(panelR);

        this.interactiveDoors.push({
            group: doorGroup,
            panelL,
            panelR,
            openXOffset: 2.2,
            triggerCenter: new THREE.Vector3(x, 1.6, z),
            triggerRadius: 6.0,
            openProgress: 0.0,
            isOpen: false
        });
    }

    buildRamp(x, y, z, width, length, height, rotationY) {
        const rampGroup = new THREE.Group();
        rampGroup.position.set(x, y, z);
        rampGroup.rotation.y = rotationY;
        
        const mat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.8, roughness: 0.3 });
        const rampGeo = new THREE.BoxGeometry(width, 0.2, length);
        const ramp = new THREE.Mesh(rampGeo, mat);
        
        const angle = Math.asin(height / length);
        ramp.rotation.x = -angle;
        ramp.position.y = height / 2;
        
        ramp.castShadow = true;
        ramp.receiveShadow = true;
        rampGroup.add(ramp);
        
        const railMat = new THREE.MeshBasicMaterial({ color: 0x00fffc });
        const railL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, length), railMat);
        railL.position.set(-width/2, height/2 + 0.4, 0);
        railL.rotation.x = -angle;
        rampGroup.add(railL);
        
        const railR = railL.clone();
        railR.position.x = width/2;
        rampGroup.add(railR);
        
        this.scene.add(rampGroup);
        
        this.baseColliders.push(new THREE.Box3().setFromObject(ramp));
    }

    addRampToRoof(bx, bz, roofHeight, wallDirection, buildingSize) {
        const length = Math.max(12, roofHeight * 2.2);
        const width = 3.0;
        
        let rx = bx;
        let rz = bz;
        let rotY = 0;
        
        if (wallDirection === 'N') {
            rx = bx - buildingSize / 2 - width / 2;
            rz = bz;
            rotY = 0;
        } else if (wallDirection === 'S') {
            rx = bx + buildingSize / 2 + width / 2;
            rz = bz;
            rotY = Math.PI;
        } else if (wallDirection === 'E') {
            rx = bx;
            rz = bz - buildingSize / 2 - width / 2;
            rotY = Math.PI / 2;
        } else if (wallDirection === 'W') {
            rx = bx;
            rz = bz + buildingSize / 2 + width / 2;
            rotY = -Math.PI / 2;
        }
        
        this.buildRamp(rx, 0.1, rz, width, length, roofHeight, rotY);
    }

    buildSafehouse(bx, bz, name, type) {
        // Floor
        const floorGeo = new THREE.BoxGeometry(22, 0.2, 18);
        const floorMat = new THREE.MeshStandardMaterial({ color: 0x333344, roughness: 0.8 });
        const floor = new THREE.Mesh(floorGeo, floorMat);
        floor.position.set(bx, 0.1, bz);
        floor.receiveShadow = true;
        this.scene.add(floor);

        // Walls (plaster)
        const wallMat = new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.6 });
        const wLeft = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 18), wallMat);
        wLeft.position.set(bx - 11, 2.5, bz);
        this.scene.add(wLeft);
        this.baseColliders.push(new THREE.Box3().setFromObject(wLeft));

        const wRight = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 18), wallMat);
        wRight.position.set(bx + 11, 2.5, bz);
        this.scene.add(wRight);
        this.baseColliders.push(new THREE.Box3().setFromObject(wRight));

        const wBack = new THREE.Mesh(new THREE.BoxGeometry(22, 5, 0.5), wallMat);
        wBack.position.set(bx, 2.5, bz + 9);
        this.scene.add(wBack);
        this.baseColliders.push(new THREE.Box3().setFromObject(wBack));

        // Front wall (hollow for sliding doors)
        const wFrontL = new THREE.Mesh(new THREE.BoxGeometry(8, 5, 0.5), wallMat);
        wFrontL.position.set(bx - 7, 2.5, bz - 9);
        this.scene.add(wFrontL);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFrontL));

        const wFrontR = new THREE.Mesh(new THREE.BoxGeometry(8, 5, 0.5), wallMat);
        wFrontR.position.set(bx + 7, 2.5, bz - 9);
        this.scene.add(wFrontR);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFrontR));

        const wFrontT = new THREE.Mesh(new THREE.BoxGeometry(6, 1.8, 0.5), wallMat);
        wFrontT.position.set(bx, 4.1, bz - 9);
        this.scene.add(wFrontT);

        // Roof
        const roofMat = new THREE.MeshStandardMaterial({ color: 0xdd4422, roughness: 0.7 });
        const roof = new THREE.Mesh(new THREE.BoxGeometry(22.5, 0.4, 18.5), roofMat);
        roof.position.set(bx, 5.2, bz);
        roof.castShadow = true;
        this.scene.add(roof);
        this.interiors.push({ roof, center: new THREE.Vector3(bx, 2.6, bz), size: new THREE.Vector3(22.5, 5.2, 18.5) });

        // Bed (prop)
        const bedMat = new THREE.MeshStandardMaterial({ color: 0x332211, roughness: 0.8 });
        const bed = new THREE.Mesh(new THREE.BoxGeometry(3, 0.8, 4), bedMat);
        bed.position.set(bx - 7, 0.4, bz + 4);
        this.scene.add(bed);
        this.baseColliders.push(new THREE.Box3().setFromObject(bed));

        // Wardrobe/Customization trigger indicator (Cyan glowing ring on floor)
        const ringGeo = new THREE.RingGeometry(1.5, 1.8, 16);
        ringGeo.rotateX(-Math.PI/2);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0x00fffc, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        const wInfo = this.wardrobes.find(w => w.id === type);
        if (wInfo) {
            ring.position.set(wInfo.x, 0.12, wInfo.z);
            this.scene.add(ring);
        }

        // Sliding Doors
        this.buildInteractiveDoors(bx, bz - 9, 0);
    }

    buildPoliceStation(bx, bz) {
        // Floor
        const floor = new THREE.Mesh(new THREE.BoxGeometry(32, 0.2, 24), new THREE.MeshStandardMaterial({ color: 0x333333 }));
        floor.position.set(bx, 0.1, bz);
        this.scene.add(floor);

        // Exterior blue/grey concrete walls
        const wallMat = new THREE.MeshStandardMaterial({ color: 0x4f5d75, roughness: 0.7 });
        const wL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6, 24), wallMat);
        wL.position.set(bx - 16, 3, bz);
        this.scene.add(wL);
        this.baseColliders.push(new THREE.Box3().setFromObject(wL));

        const wR = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6, 24), wallMat);
        wR.position.set(bx + 16, 3, bz);
        this.scene.add(wR);
        this.baseColliders.push(new THREE.Box3().setFromObject(wR));

        const wB = new THREE.Mesh(new THREE.BoxGeometry(32, 6, 0.6), wallMat);
        wB.position.set(bx, 3, bz + 12);
        this.scene.add(wB);
        this.baseColliders.push(new THREE.Box3().setFromObject(wB));

        // Front Wall Left & Right
        const wFL = new THREE.Mesh(new THREE.BoxGeometry(13, 6, 0.6), wallMat);
        wFL.position.set(bx - 9.5, 3, bz - 12);
        this.scene.add(wFL);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFL));

        const wFR = new THREE.Mesh(new THREE.BoxGeometry(13, 6, 0.6), wallMat);
        wFR.position.set(bx + 9.5, 3, bz - 12);
        this.scene.add(wFR);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFR));

        const wFT = new THREE.Mesh(new THREE.BoxGeometry(6, 2.2, 0.6), wallMat);
        wFT.position.set(bx, 4.9, bz - 12);
        this.scene.add(wFT);

        // Removable Police Roof
        const roofMat = new THREE.MeshStandardMaterial({ color: 0x111122, metalness: 0.8 });
        const roof = new THREE.Mesh(new THREE.BoxGeometry(32.5, 0.4, 24.5), roofMat);
        roof.position.set(bx, 6.2, bz);
        this.scene.add(roof);
        this.interiors.push({ roof, center: new THREE.Vector3(bx, 3.1, bz), size: new THREE.Vector3(32.5, 6.2, 24.5) });

        // Furnish Interior: Counter, jail cell bars, desks
        const counter = new THREE.Mesh(new THREE.BoxGeometry(10, 1.2, 1.5), new THREE.MeshStandardMaterial({ color: 0x222222 }));
        counter.position.set(bx - 5, 0.7, bz - 4);
        this.scene.add(counter);
        this.baseColliders.push(new THREE.Box3().setFromObject(counter));

        // Jail Cell Bars (hollow grid)
        const cellBars = new THREE.Mesh(new THREE.BoxGeometry(0.2, 5.8, 8), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.9 }));
        cellBars.position.set(bx + 8, 3, bz + 4);
        this.scene.add(cellBars);
        this.baseColliders.push(new THREE.Box3().setFromObject(cellBars));

        // Front sliding doors
        this.buildInteractiveDoors(bx, bz - 12, 0);
    }

    buildWeaponShop(bx, bz) {
        // Floor
        const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.2, 20), new THREE.MeshStandardMaterial({ color: 0x222222 }));
        floor.position.set(bx, 0.1, bz);
        this.scene.add(floor);

        // Walls
        const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e1e1e, metalness: 0.8, roughness: 0.2 });
        const wL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 20), wallMat);
        wL.position.set(bx - 10, 2.5, bz);
        this.scene.add(wL);
        this.baseColliders.push(new THREE.Box3().setFromObject(wL));

        const wR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 20), wallMat);
        wR.position.set(bx + 10, 2.5, bz);
        this.scene.add(wR);
        this.baseColliders.push(new THREE.Box3().setFromObject(wR));

        const wB = new THREE.Mesh(new THREE.BoxGeometry(20, 5, 0.5), wallMat);
        wB.position.set(bx, 2.5, bz + 10);
        this.scene.add(wB);
        this.baseColliders.push(new THREE.Box3().setFromObject(wB));

        // Front
        const wFL = new THREE.Mesh(new THREE.BoxGeometry(7, 5, 0.5), wallMat);
        wFL.position.set(bx - 6.5, 2.5, bz - 10);
        this.scene.add(wFL);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFL));

        const wFR = new THREE.Mesh(new THREE.BoxGeometry(7, 5, 0.5), wallMat);
        wFR.position.set(bx + 6.5, 2.5, bz - 10);
        this.scene.add(wFR);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFR));

        const wFT = new THREE.Mesh(new THREE.BoxGeometry(6, 1.8, 0.5), wallMat);
        wFT.position.set(bx, 4.1, bz - 10);
        this.scene.add(wFT);

        // Removable Roof
        const roof = new THREE.Mesh(new THREE.BoxGeometry(20.5, 0.4, 20.5), new THREE.MeshStandardMaterial({ color: 0x333333 }));
        roof.position.set(bx, 5.2, bz);
        this.scene.add(roof);
        this.interiors.push({ roof, center: new THREE.Vector3(bx, 2.6, bz), size: new THREE.Vector3(20.5, 5.2, 20.5) });

        // Counter with guns displayed (simple colored shapes)
        const counter = new THREE.Mesh(new THREE.BoxGeometry(8, 1.2, 1.5), new THREE.MeshStandardMaterial({ color: 0x555555 }));
        counter.position.set(bx, 0.7, bz);
        this.scene.add(counter);
        this.baseColliders.push(new THREE.Box3().setFromObject(counter));

        // Weapon buy zone indicator (red glowing ring on floor)
        const ringGeo = new THREE.RingGeometry(2.5, 3.0, 16);
        ringGeo.rotateX(-Math.PI/2);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xff3300, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(bx, 0.12, bz - 4);
        this.scene.add(ring);
        this.weaponShopPos = new THREE.Vector3(bx, 0.1, bz - 4); // for trigger check

        // Sliding Doors
        this.buildInteractiveDoors(bx, bz - 10, 0);
    }

    buildDiner(bx, bz) {
        // Floor
        const floor = new THREE.Mesh(new THREE.BoxGeometry(18, 0.2, 18), new THREE.MeshStandardMaterial({ color: 0x332211 }));
        floor.position.set(bx, 0.1, bz);
        this.scene.add(floor);

        // Retro red/white diner walls
        const wallMat = new THREE.MeshStandardMaterial({ color: 0xdd2222, roughness: 0.3 });
        const wL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.5, 18), wallMat);
        wL.position.set(bx - 9, 2.25, bz);
        this.scene.add(wL);
        this.baseColliders.push(new THREE.Box3().setFromObject(wL));

        const wR = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.5, 18), wallMat);
        wR.position.set(bx + 9, 2.25, bz);
        this.scene.add(wR);
        this.baseColliders.push(new THREE.Box3().setFromObject(wR));

        const wB = new THREE.Mesh(new THREE.BoxGeometry(18, 4.5, 0.4), wallMat);
        wB.position.set(bx, 2.25, bz + 9);
        this.scene.add(wB);
        this.baseColliders.push(new THREE.Box3().setFromObject(wB));

        // Front
        const wFL = new THREE.Mesh(new THREE.BoxGeometry(6, 4.5, 0.4), wallMat);
        wFL.position.set(bx - 6, 2.25, bz - 9);
        this.scene.add(wFL);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFL));

        const wFR = new THREE.Mesh(new THREE.BoxGeometry(6, 4.5, 0.4), wallMat);
        wFR.position.set(bx + 6, 2.25, bz - 9);
        this.scene.add(wFR);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFR));

        const wFT = new THREE.Mesh(new THREE.BoxGeometry(6, 1.3, 0.4), wallMat);
        wFT.position.set(bx, 3.85, bz - 9);
        this.scene.add(wFT);

        // Removable Roof
        const roof = new THREE.Mesh(new THREE.BoxGeometry(18.5, 0.4, 18.5), new THREE.MeshStandardMaterial({ color: 0xffffff }));
        roof.position.set(bx, 4.7, bz);
        this.scene.add(roof);
        this.interiors.push({ roof, center: new THREE.Vector3(bx, 2.35, bz), size: new THREE.Vector3(18.5, 4.7, 18.5) });

        // Furnish Interior: Counter, tables, stools
        const counter = new THREE.Mesh(new THREE.BoxGeometry(7, 1.1, 1.2), new THREE.MeshStandardMaterial({ color: 0xffffff }));
        counter.position.set(bx - 4, 0.65, bz);
        this.scene.add(counter);
        this.baseColliders.push(new THREE.Box3().setFromObject(counter));

        // Diner Eat trigger (yellow glowing ring)
        const ringGeo = new THREE.RingGeometry(2.0, 2.5, 16);
        ringGeo.rotateX(-Math.PI/2);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xffcc00, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(bx, 0.12, bz - 4);
        this.scene.add(ring);
        this.restaurantPos = new THREE.Vector3(bx, 0.1, bz - 4);

        // Sliding Doors
        this.buildInteractiveDoors(bx, bz - 9, 0);
    }

    buildEastClinic(bx, bz) {
        // Floor
        const floor = new THREE.Mesh(new THREE.BoxGeometry(22, 0.2, 16), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
        floor.position.set(bx, 0.1, bz);
        this.scene.add(floor);

        // Clean white/teal walls
        const wallMat = new THREE.MeshStandardMaterial({ color: 0xe0f2f1, roughness: 0.4 });
        const wL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.0, 16), wallMat);
        wL.position.set(bx - 11, 2.5, bz);
        this.scene.add(wL);
        this.baseColliders.push(new THREE.Box3().setFromObject(wL));

        const wR = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.0, 16), wallMat);
        wR.position.set(bx + 11, 2.5, bz);
        this.scene.add(wR);
        this.baseColliders.push(new THREE.Box3().setFromObject(wR));

        const wB = new THREE.Mesh(new THREE.BoxGeometry(22, 5.0, 0.4), wallMat);
        wB.position.set(bx, 2.5, bz + 8);
        this.scene.add(wB);
        this.baseColliders.push(new THREE.Box3().setFromObject(wB));

        // Front
        const wFL = new THREE.Mesh(new THREE.BoxGeometry(8, 5.0, 0.4), wallMat);
        wFL.position.set(bx - 7, 2.5, bz - 8);
        this.scene.add(wFL);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFL));

        const wFR = new THREE.Mesh(new THREE.BoxGeometry(8, 5.0, 0.4), wallMat);
        wFR.position.set(bx + 7, 2.5, bz - 8);
        this.scene.add(wFR);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFR));

        const wFT = new THREE.Mesh(new THREE.BoxGeometry(6, 1.8, 0.4), wallMat);
        wFT.position.set(bx, 4.1, bz - 8);
        this.scene.add(wFT);

        // Removable Roof
        const roof = new THREE.Mesh(new THREE.BoxGeometry(22.5, 0.4, 16.5), new THREE.MeshStandardMaterial({ color: 0x008080 }));
        roof.position.set(bx, 5.2, bz);
        this.scene.add(roof);
        this.interiors.push({ roof, center: new THREE.Vector3(bx, 2.6, bz), size: new THREE.Vector3(22.5, 5.2, 16.5) });

        // Medical beds
        const medicalBedMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
        for (let bxOffset = -6; bxOffset <= 6; bxOffset += 6) {
            const bed = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 3.2), medicalBedMat);
            bed.position.set(bx + bxOffset, 0.4, bz + 3);
            this.scene.add(bed);
            this.baseColliders.push(new THREE.Box3().setFromObject(bed));
        }

        // Clinic healing trigger ring (Green glowing ring)
        const ringGeo = new THREE.RingGeometry(2.5, 3.0, 16);
        ringGeo.rotateX(-Math.PI/2);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0x00ff88, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(bx, 0.12, bz - 3);
        this.scene.add(ring);
        this.eastClinicPos = new THREE.Vector3(bx, 0.1, bz - 3);

        // Sliding Doors
        this.buildInteractiveDoors(bx, bz - 8, 0);
    }

    buildSchool(bx, bz) {
        // Floor
        const floor = new THREE.Mesh(new THREE.BoxGeometry(28, 0.2, 22), new THREE.MeshStandardMaterial({ color: 0x555555 }));
        floor.position.set(bx, 0.1, bz);
        this.scene.add(floor);

        // Classic brick school walls
        const wallMat = new THREE.MeshStandardMaterial({ color: 0x8b0000, roughness: 0.9 }); // dark red brick
        const wL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.5, 22), wallMat);
        wL.position.set(bx - 14, 2.75, bz);
        this.scene.add(wL);
        this.baseColliders.push(new THREE.Box3().setFromObject(wL));

        const wR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.5, 22), wallMat);
        wR.position.set(bx + 14, 2.75, bz);
        this.scene.add(wR);
        this.baseColliders.push(new THREE.Box3().setFromObject(wR));

        const wB = new THREE.Mesh(new THREE.BoxGeometry(28, 5.5, 0.5), wallMat);
        wB.position.set(bx, 2.75, bz + 11);
        this.scene.add(wB);
        this.baseColliders.push(new THREE.Box3().setFromObject(wB));

        // Front
        const wFL = new THREE.Mesh(new THREE.BoxGeometry(11, 5.5, 0.5), wallMat);
        wFL.position.set(bx - 8.5, 2.75, bz - 11);
        this.scene.add(wFL);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFL));

        const wFR = new THREE.Mesh(new THREE.BoxGeometry(11, 5.5, 0.5), wallMat);
        wFR.position.set(bx + 8.5, 2.75, bz - 11);
        this.scene.add(wFR);
        this.baseColliders.push(new THREE.Box3().setFromObject(wFR));

        const wFT = new THREE.Mesh(new THREE.BoxGeometry(6, 2.3, 0.5), wallMat);
        wFT.position.set(bx, 4.35, bz - 11);
        this.scene.add(wFT);

        // Removable Roof
        const roof = new THREE.Mesh(new THREE.BoxGeometry(28.5, 0.4, 22.5), new THREE.MeshStandardMaterial({ color: 0x111111 }));
        roof.position.set(bx, 5.7, bz);
        this.scene.add(roof);
        this.interiors.push({ roof, center: new THREE.Vector3(bx, 2.85, bz), size: new THREE.Vector3(28.5, 5.7, 22.5) });

        // Class desks & board
        const deskMat = new THREE.MeshStandardMaterial({ color: 0x5c4033 });
        for (let dxOffset = -6; dxOffset <= 6; dxOffset += 4) {
            for (let dzOffset = -2; dzOffset <= 6; dzOffset += 4) {
                const desk = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 0.8), deskMat);
                desk.position.set(bx + dxOffset, 0.45, bz + dzOffset);
                this.scene.add(desk);
                this.baseColliders.push(new THREE.Box3().setFromObject(desk));
            }
        }

        // Sliding Doors
        this.buildInteractiveDoors(bx, bz - 11, 0);
    }

    openCustomizationMenu() {
        this.isRunning = false;
        document.exitPointerLock();
        const modal = document.getElementById('customization-modal');
        if (modal) {
            modal.classList.remove('hidden');
            modal.classList.add('active');
        }
    }

    closeCustomizationMenu() {
        const modal = document.getElementById('customization-modal');
        if (modal) {
            modal.classList.remove('active');
            modal.classList.add('hidden');
        }
        this.isRunning = true;
        this.clock.getDelta(); // reset clock delta to prevent jump
        this.animate();
    }

    applyCustomization() {
        const getSelectedColor = (pickerId) => {
            const picker = document.getElementById(pickerId);
            if (picker) {
                const selected = picker.querySelector('.color-box.selected');
                if (selected) {
                    return parseInt(selected.getAttribute('data-color'));
                }
            }
            return null;
        };

        const hairColor = getSelectedColor('hair-picker');
        const jacketColor = getSelectedColor('jacket-picker');
        const tshirtColor = getSelectedColor('tshirt-picker');

        if (this.player && hairColor !== null && jacketColor !== null && tshirtColor !== null) {
            this.player.updateCustomization(jacketColor, hairColor, tshirtColor);
            
            // Save choices to localStorage
            localStorage.setItem('sunshine_hair_color', hairColor.toString());
            localStorage.setItem('sunshine_jacket_color', jacketColor.toString());
            localStorage.setItem('sunshine_tshirt_color', tshirtColor.toString());
        }
    }

    isNearWardrobe() {
        if (!this.player) return null;
        const playerPos = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.position : this.player.mesh.position;
        for (let w of this.wardrobes) {
            const prop = this.properties.find(p => p.id === w.id);
            if (prop && prop.owned) {
                const dist = playerPos.distanceTo(new THREE.Vector3(w.x, playerPos.y, w.z));
                if (dist < 4.0) {
                    return w;
                }
            }
        }
        return null;
    }

    toggleFullscreenMap() {
        const modal = document.getElementById('map-modal');
        if (!modal) return;
        
        if (modal.classList.contains('hidden')) {
            // Open map
            this.isRunning = false;
            document.exitPointerLock();
            modal.classList.remove('hidden');
            modal.classList.add('active');
            this.drawFullscreenMap();
        } else {
            // Close map
            modal.classList.remove('active');
            modal.classList.add('hidden');
            this.isRunning = true;
            this.clock.getDelta(); // reset clock delta
            this.animate();
        }
    }

    drawFullscreenMap() {
        const canvas = document.getElementById('fullscreen-map-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        
        // Size canvas
        canvas.width = Math.min(window.innerWidth * 0.9, window.innerHeight * 0.9, 800);
        canvas.height = canvas.width;
        
        const w = canvas.width;
        const h = canvas.height;
        
        // Clear canvas
        ctx.fillStyle = '#0a0a14'; // dark background
        ctx.fillRect(0, 0, w, h);
        
        // Setup coordinate transforms
        const minX = -1350;
        const maxX = 1270;
        const minZ = -1350;
        const maxZ = 710;
        
        const worldToCanvas = (wx, wz) => {
            const cx = ((wx - minX) / (maxX - minX)) * w;
            const cy = ((wz - minZ) / (maxZ - minZ)) * h;
            return { x: cx, y: cy };
        };
        
        // Fill water as background
        ctx.fillStyle = '#002244';
        ctx.fillRect(0, 0, w, h);
        
        const totalSize = 80;
        const blockSize = 60;
        const roadWidth = 20;
        
        // Draw Land Blocks
        for (let x = -16; x <= 15; x++) {
            for (let z = -16; z <= 8; z++) {
                const isOcean = z > 8 || (x === 8 && z <= 8);
                if (isOcean) continue;
                
                const blockX = x * totalSize;
                const blockZ = z * totalSize;
                
                const pMin = worldToCanvas(blockX - blockSize/2, blockZ - blockSize/2);
                const pMax = worldToCanvas(blockX + blockSize/2, blockZ + blockSize/2);
                
                let isVillage = (x === 9 || x === 10);
                let isResidential = (x >= 11 && x <= 13);
                let isCommercial = (x >= 14 && x <= 15);
                let isAirport = x < -8;
                
                if (isAirport) {
                    ctx.fillStyle = '#1e1e24';
                } else if (isVillage) {
                    ctx.fillStyle = '#225522';
                } else if (isResidential) {
                    ctx.fillStyle = '#2d4a2d';
                } else if (isCommercial) {
                    ctx.fillStyle = '#2c2c35';
                } else {
                    ctx.fillStyle = '#1a1a2e';
                }
                
                ctx.fillRect(pMin.x, pMin.y, pMax.x - pMin.x, pMax.y - pMin.y);
                
                ctx.strokeStyle = 'rgba(255,255,255,0.05)';
                ctx.strokeRect(pMin.x, pMin.y, pMax.x - pMin.x, pMax.y - pMin.y);
            }
        }
        
        // Draw Roads
        ctx.fillStyle = '#111115';
        for (let x = -16; x <= 15; x++) {
            for (let z = -16; z <= 8; z++) {
                const isOcean = z > 8 || (x === 8 && z <= 8);
                if (isOcean) continue;
                
                const blockX = x * totalSize;
                const blockZ = z * totalSize;
                
                const hrMin = worldToCanvas(blockX - totalSize/2, blockZ + blockSize/2);
                const hrMax = worldToCanvas(blockX + totalSize/2, blockZ + blockSize/2 + roadWidth);
                ctx.fillRect(hrMin.x, hrMin.y, hrMax.x - hrMin.x, hrMax.y - hrMin.y);
                
                const vrMin = worldToCanvas(blockX + blockSize/2, blockZ - totalSize/2);
                const vrMax = worldToCanvas(blockX + blockSize/2 + roadWidth, blockZ + totalSize/2);
                ctx.fillRect(vrMin.x, vrMin.y, vrMax.x - vrMin.x, vrMax.y - vrMin.y);
            }
        }
        
        // Draw Bridge spanning river
        const brMin = worldToCanvas(8 * totalSize - totalSize/2, 0 + blockSize/2);
        const brMax = worldToCanvas(8 * totalSize + totalSize/2, 0 + blockSize/2 + roadWidth);
        ctx.fillStyle = '#33333b';
        ctx.fillRect(brMin.x, brMin.y, brMax.x - brMin.x, brMax.y - brMin.y);
        ctx.strokeStyle = '#00fffc';
        ctx.lineWidth = 2;
        ctx.strokeRect(brMin.x, brMin.y, brMax.x - brMin.x, brMax.y - brMin.y);
        
        // Helper to draw markers
        const drawMarker = (wx, wz, color, label, size = 10) => {
            const p = worldToCanvas(wx, wz);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, size/2, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.shadowColor = color;
            ctx.shadowBlur = 8;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.shadowBlur = 0;
            
            ctx.fillStyle = '#ffffff';
            ctx.font = '10px Courier New';
            ctx.textAlign = 'center';
            ctx.fillText(label, p.x, p.y - size/2 - 4);
        };
        
        // Draw Properties
        this.properties.forEach(prop => {
            const color = prop.owned ? '#00ff66' : '#ffd700';
            drawMarker(prop.x, prop.z, color, prop.name, 12);
        });
        
        // Draw static landmarks
        drawMarker(80, -80, '#0055ff', 'Police Dept', 10);
        drawMarker(-160, -80, '#ff3300', 'Ammu-Nation', 10);
        drawMarker(-80, 80, '#ffaa00', 'Cluckin Bell', 10);
        drawMarker(0, 160, '#ff0033', 'Central Hospital', 10);
        
        // Draw District labels
        const drawDistrictLabel = (wx, wz, text) => {
            const p = worldToCanvas(wx, wz);
            ctx.fillStyle = 'rgba(0, 255, 252, 0.95)';
            ctx.font = 'bold 13px Courier New';
            ctx.fillText(text, p.x, p.y);
        };
        drawDistrictLabel(-400, 160, 'DOWNTOWN');
        drawDistrictLabel(-960, -80, 'AIRPORT');
        drawDistrictLabel(760, -80, 'THE VILLAGE');
        drawDistrictLabel(960, 200, 'RESIDENTIAL');
        drawDistrictLabel(1200, -80, 'COMMERCIAL');
        
        // Draw Road labels
        const drawRoadLabel = (wx, wz, text, angleRad = 0) => {
            const p = worldToCanvas(wx, wz);
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(angleRad);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.font = '9px Courier New';
            ctx.fillText(text, 0, 0);
            ctx.restore();
        };
        drawRoadLabel(-400, 30, 'BROADWAY');
        drawRoadLabel(45, -400, 'NEON WAY', Math.PI/2);
        drawRoadLabel(640, 30, 'BRIDGE RD');
        
        // Draw Player Marker
        if (this.player) {
            const playerPos = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.position : this.player.mesh.position;
            const p = worldToCanvas(playerPos.x, playerPos.z);
            const yaw = this.drivingState && this.playerVehicle ? this.playerVehicle.mesh.rotation.y : this.player.yaw;
            
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(-yaw + Math.PI);
            
            ctx.fillStyle = '#00fffc';
            ctx.shadowColor = '#00fffc';
            ctx.shadowBlur = 10;
            
            ctx.beginPath();
            ctx.moveTo(0, -8);
            ctx.lineTo(-6, 8);
            ctx.lineTo(0, 4);
            ctx.lineTo(6, 8);
            ctx.closePath();
            ctx.fill();
            
            ctx.restore();
        }
    }
}

window.onload = () => {
    window.gameInstance = new Game();
};
