import * as THREE from 'three';
import { audio } from './audio.js';
import { ui } from './ui.js';

function applyRimLighting(material, colorHex, intensity = 1.0, power = 3.0) {
    material.onBeforeCompile = (shader) => {
        shader.uniforms.rimColor = { value: new THREE.Color(colorHex) };
        shader.uniforms.rimIntensity = { value: intensity };
        shader.uniforms.rimPower = { value: power };
        
        shader.fragmentShader = shader.fragmentShader.replace(
            `#include <common>`,
            `#include <common>
            uniform vec3 rimColor;
            uniform float rimIntensity;
            uniform float rimPower;`
        );
        
        shader.fragmentShader = shader.fragmentShader.replace(
            `#include <dithering_fragment>`,
            `#include <dithering_fragment>
            #ifdef DOUBLE_SIDED
                vec3 fNormal = normalize(vNormal) * (float(gl_FrontFacing) * 2.0 - 1.0);
            #else
                vec3 fNormal = normalize(vNormal);
            #endif
            vec3 viewDir = normalize(vViewPosition);
            float rim = 1.0 - max(0.0, dot(fNormal, viewDir));
            rim = pow(rim, rimPower);
            gl_FragColor.rgb += rimColor * rim * rimIntensity;`
        );
    };
    material.userData.customMaterial = true;
}

export class Particle {
    constructor(scene, position, color, count = 10, speed = 5) {
        this.scene = scene;
        this.particles = [];
        this.group = new THREE.Group();
        
        const geo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
        const mat = new THREE.MeshBasicMaterial({ color: color });
        
        let actualCount = count;
        if (window.gameInstance && window.gameInstance.graphicsQuality === 'low') {
            actualCount = Math.max(1, Math.floor(count * 0.3));
        }
        for (let i = 0; i < actualCount; i++) {
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.copy(position);
            
            // Random direction with upward bias
            const velocity = new THREE.Vector3(
                (Math.random() - 0.5) * speed,
                (Math.random() - 0.5) * speed + 2.0,
                (Math.random() - 0.5) * speed
            );
            
            this.particles.push({ mesh, velocity });
            this.group.add(mesh);
        }
        
        this.group.userData.dynamic = true;
        this.scene.add(this.group);
        this.life = 0.4; // seconds
    }
    
    update(delta) {
        this.life -= delta;
        if (this.life <= 0) {
            this.scene.remove(this.group);
            return false; // destroy
        }
        
        this.particles.forEach(p => {
            p.mesh.position.add(p.velocity.clone().multiplyScalar(delta));
            p.velocity.y -= 9.8 * delta; // gravity
            p.mesh.scale.multiplyScalar(0.9); // shrink
        });
        return true;
    }
}

export class Player {
    constructor(scene, camera, spawnPoint) {
        this.scene = scene;
        this.camera = camera;
        
        // Initialize player properties
        this.health = 100;
        this.maxHealth = 100;
        this.speed = 30.0;
        this.sprintMultiplier = 2.33;
        this.yaw = 0;
        this.pitch = 0;
        this.velocity = new THREE.Vector3(0, 0, 0);
        this.onGround = false;
        this.walkCycle = 0;
        this.cameraOffset = new THREE.Vector3(0, 2.5, 5);
        
        // Player Mesh (Humanoid Boy - Overhauled)
        this.mesh = new THREE.Group();
        this.mesh.userData.dynamic = true;
        this.mesh.position.copy(spawnPoint || new THREE.Vector3(0, 0, 0));
        this.scene.add(this.mesh);
        
        // AAA PBR Materials matching Pixar Stylized color palette
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xffccaa, roughness: 0.5 });
        const armorMat = new THREE.MeshStandardMaterial({ color: 0x0022aa, metalness: 0.9, roughness: 0.15 }); // shining cobalt blue
        const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.95, roughness: 0.1 }); // shining gold
        applyRimLighting(armorMat, 0x00fffc, 1.5, 3.0);
        applyRimLighting(goldTrimMat, 0xffd700, 1.5, 3.0);
        const undersuitMat = new THREE.MeshStandardMaterial({ color: 0x151522, roughness: 0.85 }); // dark carbon suit
        const shoeMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 });
        const neonCoreMat = new THREE.MeshBasicMaterial({ color: 0x00fffc }); // glowing cyan
        const visorMat = new THREE.MeshBasicMaterial({ color: 0xffa500 }); // glowing sunset orange visor
        const metalDarkMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8, roughness: 0.3 });

        // Head (rounded sphere with face details)
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 20), skinMat);
        head.position.y = 1.65;
        head.castShadow = true;
        this.mesh.add(head);

        // Eyes (glowing cyan neon)
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0x00fffc });
        const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), eyeMat);
        leftEye.position.set(-0.08, 1.70, -0.22);
        this.mesh.add(leftEye);
        const rightEye = leftEye.clone();
        rightEye.position.x = 0.08;
        this.mesh.add(rightEye);

        // Stylized Nose
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 4), skinMat);
        nose.rotation.x = Math.PI / 2;
        nose.position.set(0, 1.63, -0.25);
        this.mesh.add(nose);

        // Stylized spiky techwear hair
        const hairGroup = new THREE.Group();
        const hairMat = new THREE.MeshStandardMaterial({ color: 0xffd700, roughness: 0.6 }); // Golden yellow hair
        this.hairMat = hairMat;
        const hairBase = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.15, 0.52), hairMat);
        hairBase.position.set(0, 1.8, 0.04);
        hairGroup.add(hairBase);

        // Hair spikes
        const spikeOffsets = [
            { x: -0.18, y: 1.88, z: 0.18 },
            { x: 0, y: 1.91, z: 0.18 },
            { x: 0.18, y: 1.88, z: 0.18 },
            { x: -0.15, y: 1.88, z: -0.05 },
            { x: 0.15, y: 1.88, z: -0.05 },
            { x: 0, y: 1.93, z: -0.1 },
            { x: -0.08, y: 1.9, z: -0.16 },
            { x: 0.08, y: 1.9, z: -0.16 },
            { x: 0, y: 1.85, z: -0.25 } // fringe spike
        ];
        spikeOffsets.forEach(pos => {
            const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.25, 4), hairMat);
            spike.position.set(pos.x, pos.y, pos.z);
            spike.rotation.x = (Math.random() - 0.5) * 0.4 - 0.1;
            spike.rotation.z = (Math.random() - 0.5) * 0.4;
            hairGroup.add(spike);
        });
        this.mesh.add(hairGroup);

        // Neck
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.15, 8), skinMat);
        neck.position.y = 1.45;
        neck.castShadow = true;
        this.mesh.add(neck);

        // Cyber Visor (glowing orange)
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.08), visorMat);
        visor.position.set(0, 1.74, -0.2);
        this.mesh.add(visor);

        // Torso (Techwear cyber jacket over t-shirt)
        const tShirtMat = new THREE.MeshStandardMaterial({ color: 0x151522, roughness: 0.8 });
        this.tShirtMat = tShirtMat;
        const tShirt = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.25, 0.8, 12), tShirtMat);
        tShirt.position.y = 1.05;
        tShirt.castShadow = true;
        this.mesh.add(tShirt);

        const jacketMat = new THREE.MeshStandardMaterial({ color: 0x0f0f1d, roughness: 0.4 }); // Techwear jacket
        this.jacketMat = jacketMat;
        const jacketPlateMat = new THREE.MeshStandardMaterial({ color: 0x00fffc, emissive: 0x00fffc, emissiveIntensity: 0.6 }); // Glowing cyan zippers
        const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.76, 12), jacketMat);
        jacket.position.y = 1.05;
        jacket.castShadow = true;
        this.mesh.add(jacket);

        // Left and Right jacket flaps
        const flapL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.12), jacketMat);
        flapL.position.set(-0.16, 1.1, -0.28);
        flapL.rotation.y = 0.4;
        this.mesh.add(flapL);
        const flapR = flapL.clone();
        flapR.position.x = 0.16;
        flapR.rotation.y = -0.4;
        this.mesh.add(flapR);

        // Zipper neon lines
        const zipperL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.58, 0.02), jacketPlateMat);
        zipperL.position.set(-0.1, 1.1, -0.32);
        this.mesh.add(zipperL);
        const zipperR = zipperL.clone();
        zipperR.position.x = 0.1;
        this.mesh.add(zipperR);

        // Glowing Energy Core on Chest
        const reactorCore = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 12), neonCoreMat);
        reactorCore.rotateX(Math.PI / 2);
        reactorCore.position.set(0, 1.22, -0.26);
        this.mesh.add(reactorCore);

        // Shoulder plates (Pauldrons)
        const pauldronGeo = new THREE.SphereGeometry(0.16, 8, 8);
        const lPauldron = new THREE.Mesh(pauldronGeo, goldTrimMat);
        lPauldron.position.set(-0.45, 1.35, 0);
        this.mesh.add(lPauldron);
        const rPauldron = new THREE.Mesh(pauldronGeo, goldTrimMat);
        rPauldron.position.set(0.45, 1.35, 0);
        this.mesh.add(rPauldron);

        // Double Thruster Sci-Fi Jetpack (replaced backpack)
        this.jetpack = new THREE.Group();
        const thrusterGeo = new THREE.CylinderGeometry(0.14, 0.1, 0.6, 12);
        const engineL = new THREE.Mesh(thrusterGeo, metalDarkMat);
        engineL.position.set(-0.25, 1.05, 0.24);
        this.jetpack.add(engineL);
        const engineR = new THREE.Mesh(thrusterGeo, metalDarkMat);
        engineR.position.set(0.25, 1.05, 0.24);
        this.jetpack.add(engineR);

        const nozzleGeo = new THREE.CylinderGeometry(0.1, 0.12, 0.12, 12);
        const nozzleL = new THREE.Mesh(nozzleGeo, goldTrimMat);
        nozzleL.position.set(-0.25, 0.7, 0.24);
        this.jetpack.add(nozzleL);
        const nozzleR = new THREE.Mesh(nozzleGeo, goldTrimMat);
        nozzleR.position.set(0.25, 0.7, 0.24);
        this.jetpack.add(nozzleR);

        const flameMat = new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0.8 });
        const flameGeo = new THREE.ConeGeometry(0.08, 0.2, 8);
        flameGeo.rotateX(Math.PI);
        this.thrusterFlameL = new THREE.Mesh(flameGeo, flameMat);
        this.thrusterFlameL.position.set(-0.25, 0.54, 0.24);
        this.jetpack.add(this.thrusterFlameL);
        this.thrusterFlameR = new THREE.Mesh(flameGeo, flameMat);
        this.thrusterFlameR.position.set(0.25, 0.54, 0.24);
        this.jetpack.add(this.thrusterFlameR);

        this.mesh.add(this.jetpack);

        // Arms (detailed cylinders with skin-colored hands)
        const armGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.6, 8);
        this.leftArm = new THREE.Group();
        const lArmMesh = new THREE.Mesh(armGeo, armorMat);
        lArmMesh.position.y = -0.3;
        lArmMesh.castShadow = true;
        this.leftArm.add(lArmMesh);
        const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), skinMat);
        lHand.position.y = -0.62;
        this.leftArm.add(lHand);
        this.leftArm.position.set(-0.42, 1.35, 0);
        this.mesh.add(this.leftArm);

        this.rightArm = new THREE.Group();
        const rArmMesh = new THREE.Mesh(armGeo, armorMat);
        rArmMesh.position.y = -0.3;
        rArmMesh.castShadow = true;
        this.rightArm.add(rArmMesh);
        const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), skinMat);
        rHand.position.y = -0.62;
        this.rightArm.add(rHand);
        this.rightArm.position.set(0.42, 1.35, 0);
        this.mesh.add(this.rightArm);

        // Techwear pants & high-top boots
        const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1d222d, roughness: 0.85 }); // techwear denim
        const bootMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 }); // leather boots
        const bootSoleMat = new THREE.MeshStandardMaterial({ color: 0x00fffc, roughness: 0.2 }); // glowing cyan sole
        const kneeArmorMat = new THREE.MeshStandardMaterial({ color: 0x0022aa, metalness: 0.8, roughness: 0.2 });

        const legGeo = new THREE.CylinderGeometry(0.13, 0.11, 0.65, 8);

        this.leftLeg = new THREE.Group();
        const lLegMesh = new THREE.Mesh(legGeo, pantsMat);
        lLegMesh.position.y = -0.325;
        lLegMesh.castShadow = true;
        this.leftLeg.add(lLegMesh);

        const lPocket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.14), pantsMat);
        lPocket.position.set(-0.12, -0.2, 0);
        lPocket.rotation.z = -0.1;
        this.leftLeg.add(lPocket);

        const lKneePad = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.08), kneeArmorMat);
        lKneePad.position.set(0, -0.25, -0.12);
        this.leftLeg.add(lKneePad);

        const lBootBase = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.28), bootMat);
        lBootBase.position.set(0, -0.62, -0.05);
        lBootBase.castShadow = true;
        this.leftLeg.add(lBootBase);

        const lBootSole = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.03, 0.29), bootSoleMat);
        lBootSole.position.set(0, -0.705, -0.05);
        this.leftLeg.add(lBootSole);

        this.leftLeg.position.set(-0.16, 0.7, 0);
        this.mesh.add(this.leftLeg);

        this.rightLeg = new THREE.Group();
        const rLegMesh = new THREE.Mesh(legGeo, pantsMat);
        rLegMesh.position.y = -0.325;
        rLegMesh.castShadow = true;
        this.rightLeg.add(rLegMesh);

        const rPocket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.14), pantsMat);
        rPocket.position.set(0.12, -0.2, 0);
        rPocket.rotation.z = 0.1;
        this.rightLeg.add(rPocket);

        const rKneePad = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.08), kneeArmorMat);
        rKneePad.position.set(0, -0.25, -0.12);
        this.rightLeg.add(rKneePad);

        const rBootBase = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.28), bootMat);
        rBootBase.position.set(0, -0.62, -0.05);
        rBootBase.castShadow = true;
        this.rightLeg.add(rBootBase);

        const rBootSole = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.03, 0.29), bootSoleMat);
        rBootSole.position.set(0, -0.705, -0.05);
        this.rightLeg.add(rBootSole);

        this.rightLeg.position.set(0.16, 0.7, 0);
        this.mesh.add(this.rightLeg);
        
        // Gun setup (Futuristic Photon Rifle)
        this.gun = new THREE.Group();
        const gunDarkMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.85, roughness: 0.25 });
        const gunGoldMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.95, roughness: 0.1 });
        const energyCellMat = new THREE.MeshBasicMaterial({ color: 0x00fffc }); // glowing cyan
        
        // Barrel
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 8), gunDarkMat);
        barrel.rotateX(Math.PI / 2);
        barrel.position.set(0, 0.1, -0.2);
        this.gun.add(barrel);
        
        // Laser Core tube
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 8), energyCellMat);
        core.rotateX(Math.PI / 2);
        core.position.set(0, 0.1, -0.2);
        this.gun.add(core);

        // Body
        const gBody = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.65), gunDarkMat);
        gBody.position.set(0, 0.08, 0.2);
        this.gun.add(gBody);

        // Gold Trim lines
        const trimL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, 0.67), gunGoldMat);
        trimL.position.set(-0.07, 0.08, 0.2);
        this.gun.add(trimL);
        const trimR = trimL.clone();
        trimR.position.x = 0.07;
        this.gun.add(trimR);
        
        // Grip
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.12), gunDarkMat);
        grip.position.set(0, -0.12, 0.35);
        grip.rotation.x = -0.25;
        this.gun.add(grip);
        
        // Glowing cyan energy magazine
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.14), energyCellMat);
        mag.position.set(0, -0.12, 0.12);
        mag.rotation.x = 0.12;
        this.gun.add(mag);

        // Attach gun to right arm (at the hand position)
        this.gun.position.set(0, -0.62, -0.1);
        this.rightArm.add(this.gun);
        
        // Raise right arm to aim
        this.rightArm.rotation.x = -Math.PI / 2;

        this.lastShootTime = 0;
        this.shootCooldown = 0.15;
        this.isAiming = false;
        this.recoilOffset = 0;

        // Load saved customization colors
        const savedHair = localStorage.getItem('sunshine_hair_color');
        const savedJacket = localStorage.getItem('sunshine_jacket_color');
        const savedTShirt = localStorage.getItem('sunshine_tshirt_color');
        if (savedHair) hairMat.color.setHex(parseInt(savedHair));
        if (savedJacket) jacketMat.color.setHex(parseInt(savedJacket));
        if (savedTShirt) tShirtMat.color.setHex(parseInt(savedTShirt));
    }

    setRidingPose(vehicle, delta) {
        const seatOffset = new THREE.Vector3(0, 0.45, 0.1).applyQuaternion(vehicle.mesh.quaternion);
        this.mesh.position.copy(vehicle.mesh.position).add(seatOffset);
        this.mesh.quaternion.copy(vehicle.mesh.quaternion);
        
        // Lean body forward more at higher speed
        const speedRatio = Math.abs(vehicle.velocity) / vehicle.maxSpeed;
        this.mesh.rotation.x = 0.2 + speedRatio * 0.15;
        
        // Tilt shoulders/torso based on steering angle
        const steerRot = vehicle.steerAngle * 0.4;
        this.mesh.rotation.z = -steerRot;
        
        // Holding handlebars pose (arms turn with handlebars steerRot)
        this.leftArm.rotation.set(-Math.PI / 3 + steerRot, 0, 0.25);
        this.leftArm.position.set(-0.35, 1.25, -0.2);
        
        this.rightArm.rotation.set(-Math.PI / 3 - steerRot, 0, -0.25);
        this.rightArm.position.set(0.35, 1.25, -0.2);
        
        // Foot rest pose
        this.leftLeg.rotation.set(0.65, 0, 0.15);
        this.rightLeg.rotation.set(0.65, 0, -0.15);
    }

    resetPose() {
        this.mesh.rotation.x = 0;
        this.leftArm.position.set(-0.42, 1.35, 0);
        this.leftArm.rotation.set(0, 0, 0);
        this.rightArm.position.set(0.42, 1.35, 0);
        this.rightArm.rotation.set(-Math.PI / 2, 0, 0);
        this.leftLeg.position.set(-0.16, 0.7, 0);
        this.leftLeg.rotation.set(0, 0, 0);
        this.rightLeg.position.set(0.16, 0.7, 0);
        this.rightLeg.rotation.set(0, 0, 0);
    }

    update(delta, input, colliders, enemies, game) {
        if (this.health <= 0) return;

        // Mouse look / touch camera look
        const mouseDelta = input.consumeMouseMovement();
        this.yaw -= mouseDelta.x * 0.002;
        this.pitch -= mouseDelta.y * 0.002;
        this.pitch = Math.max(-Math.PI/2.5, Math.min(Math.PI/4, this.pitch));

        // Aim Down Sights (ADS)
        this.isAiming = input.mouse.rightDown;
        
        // FOV Zoom (smooth transition)
        const targetFov = this.isAiming ? 42 : 75;
        if (Math.abs(this.camera.fov - targetFov) > 0.1) {
            this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 12 * delta);
            this.camera.updateProjectionMatrix();
        }
        
        // Camera Offset Lerp
        const targetOffset = this.isAiming ? new THREE.Vector3(0.6, 1.7, 2.2) : new THREE.Vector3(0, 2.5, 5);
        this.cameraOffset.lerp(targetOffset, 12 * delta);

        // Movement speed
        let currentSpeed = input.keys.sprint ? this.speed * this.sprintMultiplier : this.speed;
        if (this.isAiming) {
            currentSpeed = this.speed * 0.45; // walk slower while aiming
        }
        
        const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
        const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
        
        let moveDir = new THREE.Vector3(0, 0, 0);
        if (input.keys.forward) moveDir.add(forward);
        if (input.keys.backward) moveDir.sub(forward);
        if (input.keys.right) moveDir.add(right);
        if (input.keys.left) moveDir.sub(right);
        
        if (moveDir.length() > 0) {
            moveDir.normalize();
        }

        this.velocity.x = moveDir.x * currentSpeed;
        this.velocity.z = moveDir.z * currentSpeed;
        
        // Gravity
        this.velocity.y -= 28 * delta;
        
        // Jump
        if (input.keys.space && this.onGround) {
            this.velocity.y = 11;
            this.onGround = false;
        }

        // --- Vertical movement & floor ---
        const inOcean = game && game.isPositionInOcean(this.mesh.position);
        let onBridge = false;
        if (inOcean && Math.abs(this.mesh.position.x - 640) < 40 && Math.abs(this.mesh.position.z - 40) < 10 && this.mesh.position.y > 0.1) {
            onBridge = true;
        }
        const floorY = (inOcean && !onBridge) ? -10.0 : 1.0;

        let py = this.mesh.position.y + this.velocity.y * delta;
        if (py <= floorY) {
            py = floorY;
            this.velocity.y = 0;
            this.onGround = (floorY === 1.0);
        } else {
            this.onGround = false;
        }

        // --- Horizontal collision (only against solid walls, not floor-level geometry) ---
        // Player bounding box: center at feet+1, half-size 0.45 horiz, 0.9 vert
        // We only test against colliders whose top surface is above floor (min.y > 0.5)
        const PLAYER_R = 0.5; // horizontal radius
        const PLAYER_H = 1.8; // height above feet

        const checkHorizCollision = (px, pz) => {
            const boxMin = new THREE.Vector3(px - PLAYER_R, 0.2, pz - PLAYER_R);
            const boxMax = new THREE.Vector3(px + PLAYER_R, py + PLAYER_H, pz + PLAYER_R);
            const tempBB = new THREE.Box3(boxMin, boxMax);

            for (let i = 0; i < colliders.length; i++) {
                const c = colliders[i];
                // Skip floor-level geometry (sidewalks, road markings)
                if (c.max.y < 0.5) continue;
                // Fast XZ distance cull
                const cx = (c.min.x + c.max.x) * 0.5;
                const cz = (c.min.z + c.max.z) * 0.5;
                const dx = cx - px, dz = cz - pz;
                if (dx * dx + dz * dz > 1600) continue; // > 40 units away
                if (tempBB.intersectsBox(c)) return true;
            }

            // Vehicle collision
            if (game) {
                const allVehs = [...(game.vehicles || []), ...(game.ambientVehicles || [])];
                for (let v of allVehs) {
                    if (!v.active || (game.drivingState && v === game.playerVehicle)) continue;
                    const vw = v.type === 'truck' ? 3.0 : 2.5;
                    const vl = v.type === 'truck' ? 6.0 : (v.type === 'bike' ? 2.5 : 5.0);
                    const vBox = new THREE.Box3().setFromCenterAndSize(
                        new THREE.Vector3(v.mesh.position.x, 1.0, v.mesh.position.z),
                        new THREE.Vector3(vw, 2.0, vl)
                    );
                    if (tempBB.intersectsBox(vBox)) return true;
                }
            }
            return false;
        };

        // Slide-based X/Z movement
        let nx = this.mesh.position.x;
        let nz = this.mesh.position.z;

        const dx = this.velocity.x * delta;
        const dz = this.velocity.z * delta;

        if (!checkHorizCollision(nx + dx, nz)) nx += dx;
        if (!checkHorizCollision(nx, nz + dz)) nz += dz;

        this.mesh.position.set(nx, py, nz);

        // Rotate player mesh
        this.mesh.rotation.y = this.yaw;
        this.mesh.rotation.x = 0;
        this.mesh.rotation.z = 0;
        
        // Arm position (raise gun dynamically)
        // Recoil decay
        this.recoilOffset = THREE.MathUtils.lerp(this.recoilOffset, 0, 10 * delta);

        // Arm position (raise gun dynamically)
        if (this.isAiming || input.mouse.leftDown || (game.currentTime - this.lastShootTime < 2.0)) {
            // Firing, aiming, or recently shot: aim arm to match pitch
            this.rightArm.rotation.x = -Math.PI / 2 + this.pitch + this.recoilOffset;
            this.rightArm.position.set(0.25, 1.3, -0.2);
        } else {
            // Relaxed carrying stance
            this.rightArm.rotation.x = -Math.PI / 4 + this.recoilOffset;
            this.rightArm.position.set(0.42, 1.35, 0);
        }
        
        // Overhauled Cyberpunk Character Animations
        if (game.drivingState) {
            // Riding or driving state is handled by vehicle sets (e.g. setRidingPose)
            this.mesh.rotation.x = 0.25; // standard lean forward
        } else if (!this.onGround) {
            // JUMPING ANIMATION
            this.walkCycle = 0;
            // Tuck legs slightly
            this.leftLeg.rotation.set(-0.35, 0, 0.05);
            this.rightLeg.rotation.set(-0.35, 0, -0.05);
            
            // Raise arms dynamically
            this.leftArm.rotation.set(-1.0, 0, 0.1);
            if (!(this.isAiming || input.mouse.leftDown || (game.currentTime - this.lastShootTime < 2.0))) {
                this.rightArm.rotation.set(-1.0, 0, -0.1);
            }
            this.mesh.rotation.x = 0;
        } else if (moveDir.length() > 0) {
            // WALKING, RUNNING & SPRINTING ANIMATIONS
            const isSprinting = input.keys.sprint;
            const cycleSpeed = isSprinting ? currentSpeed * 0.26 : currentSpeed * 0.18;
            const swingAmp = isSprinting ? 0.85 : 0.55; // Larger swing for sprinting
            
            this.walkCycle += delta * cycleSpeed;
            if (Math.abs(Math.sin(this.walkCycle)) > 0.95 && Math.random() < 0.25) {
                audio.playFootstepSound();
            }
            
            // Leg swing
            this.leftLeg.rotation.x = Math.sin(this.walkCycle) * swingAmp;
            this.rightLeg.rotation.x = -Math.sin(this.walkCycle) * swingAmp;
            this.leftLeg.rotation.z = 0;
            this.rightLeg.rotation.z = 0;
            
            // Torso lean forward when sprinting
            this.mesh.rotation.x = isSprinting ? 0.22 : 0.0;
            
            // Arm swing (only if not aiming/shooting)
            if (this.isAiming || input.mouse.leftDown || (game.currentTime - this.lastShootTime < 2.0)) {
                this.rightArm.rotation.x = -Math.PI / 2 + this.pitch + this.recoilOffset;
                this.rightArm.position.set(0.25, 1.3, -0.2);
                this.leftArm.rotation.set(-Math.PI / 3, 0, 0.15); // support stance
            } else {
                this.leftArm.rotation.x = -Math.sin(this.walkCycle) * swingAmp * 0.7;
                this.rightArm.rotation.x = Math.sin(this.walkCycle) * swingAmp * 0.7;
                this.leftArm.rotation.y = 0;
                this.rightArm.rotation.y = 0;
                this.leftArm.rotation.z = 0.05;
                this.rightArm.rotation.z = -0.05;
                this.rightArm.position.set(0.42, 1.35, 0);
                this.leftArm.position.set(-0.42, 1.35, 0);
            }
        } else {
            // GENTLE BREATHING IDLE ANIMATION
            this.walkCycle += delta * 1.8;
            const breathe = Math.sin(this.walkCycle) * 0.025;
            
            // Reset base torso rotations
            this.mesh.rotation.x = 0;
            
            // Relaxed stance limbs
            this.leftLeg.rotation.set(0, 0, 0.05);
            this.rightLeg.rotation.set(0, 0, -0.05);
            
            if (this.isAiming || input.mouse.leftDown || (game.currentTime - this.lastShootTime < 2.0)) {
                this.rightArm.rotation.x = -Math.PI / 2 + this.pitch + this.recoilOffset;
                this.rightArm.position.set(0.25, 1.3, -0.2);
                this.leftArm.rotation.set(-Math.PI / 4 + breathe, 0, 0.2);
            } else {
                this.leftArm.rotation.set(breathe, 0, 0.05 + breathe);
                this.rightArm.rotation.set(-breathe, 0, -0.05 - breathe);
                this.rightArm.position.set(0.42, 1.35, 0);
                this.leftArm.position.set(-0.42, 1.35, 0);
            }
        }

        // Update camera position with collision avoidance
        const idealOffset = this.cameraOffset.clone();
        idealOffset.applyAxisAngle(new THREE.Vector3(1, 0, 0), this.pitch);
        idealOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
        const idealPos = this.mesh.position.clone().add(idealOffset);
        
        // Raycast from player center to ideal camera position to avoid clipping
        const playerCenter = this.mesh.position.clone().add(new THREE.Vector3(0, 1.5, 0));
        const rayDir = idealPos.clone().sub(playerCenter);
        const rayLength = rayDir.length();
        rayDir.normalize();
        
        let closestHitDist = rayLength;
        const tempRay = new THREE.Ray(playerCenter, rayDir);
        const hitPoint = new THREE.Vector3();
        
        for (let i = 0; i < colliders.length; i++) {
            const c = colliders[i];
            if (c.max.y < 0.5) continue; // Skip road level surfaces
            if (tempRay.intersectBox(c, hitPoint)) {
                const dist = playerCenter.distanceTo(hitPoint);
                if (dist < closestHitDist) {
                    closestHitDist = dist;
                }
            }
        }
        
        const finalDist = Math.max(1.0, closestHitDist - 0.25);
        const finalIdealPos = playerCenter.clone().add(rayDir.multiplyScalar(finalDist));
        this.camera.position.lerp(finalIdealPos, 0.2);
        
        let lookTarget;
        if (this.isAiming) {
            const lookDir = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(1, 0, 0), this.pitch).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
            lookTarget = this.mesh.position.clone().add(new THREE.Vector3(0, 1.5, 0)).add(lookDir.multiplyScalar(30));
        } else {
            lookTarget = this.mesh.position.clone().add(new THREE.Vector3(0, 1.5, 0));
        }
        this.camera.lookAt(lookTarget);

        // Crosshair Hover Check (Hostile Target color)
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
        
        const targets = [];
        if (game.enemies) game.enemies.forEach(e => { if (e.active) targets.push(e.mesh); });
        const allVehs = [...(game.vehicles || []), ...(game.ambientVehicles || [])];
        allVehs.forEach(v => { if (v.active && v !== game.playerVehicle) targets.push(v.mesh); });
        
        let redCrosshair = false;
        if (targets.length > 0) {
            const intersects = raycaster.intersectObjects(targets, true);
            if (intersects.length > 0 && intersects[0].distance < 80) {
                redCrosshair = true;
            }
        }
        
        const crossEl = document.getElementById('crosshair');
        if (crossEl) {
            if (redCrosshair) crossEl.classList.add('active-target');
            else crossEl.classList.remove('active-target');
        }

        // Shooting
        if (input.mouse.leftDown && game.currentTime - this.lastShootTime > this.shootCooldown) {
            this.shoot(enemies, game);
            this.lastShootTime = game.currentTime;
        }
    }

    shoot(enemies, game) {
        audio.playShootSound();
        
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
        
        const gunWorldPos = new THREE.Vector3();
        this.gun.getWorldPosition(gunWorldPos);
        
        const targets = [];
        const targetMap = new Map();
        
        enemies.forEach(e => {
            if (e.active) {
                targets.push(e.mesh);
                targetMap.set(e.mesh, e);
            }
        });
        
        const allVehs = [...(game.vehicles || []), ...(game.ambientVehicles || [])];
        allVehs.forEach(v => {
            if (v.active && v !== game.playerVehicle) {
                targets.push(v.mesh);
                targetMap.set(v.mesh, v);
            }
        });
        
        const blockades = [];
        game.scene.traverse(child => {
            if (child.isMesh && child !== this.mesh && !this.mesh.getObjectById(child.id)) {
                if (game.playerVehicle && (child === game.playerVehicle.mesh || game.playerVehicle.mesh.getObjectById(child.id))) {
                    // Skip own vehicle
                } else {
                    blockades.push(child);
                }
            }
        });
        
        const intersects = raycaster.intersectObjects(blockades, true);
        
        let hitPoint = raycaster.ray.at(120, new THREE.Vector3());
        let hitEntity = null;
        
        if (intersects.length > 0) {
            const firstHit = intersects[0];
            hitPoint.copy(firstHit.point);
            
            let obj = firstHit.object;
            while (obj) {
                if (targetMap.has(obj)) {
                    hitEntity = targetMap.get(obj);
                    break;
                }
                if (obj.userData && obj.userData.entity) {
                    hitEntity = obj.userData.entity;
                    break;
                }
                obj = obj.parent;
            }
            if (hitEntity) {
                const isEnemy = (hitEntity instanceof Enemy || hitEntity instanceof Pedestrian);
                const color = isEnemy ? 0xaa0000 : 0xffaa00; // Red blood for humans, yellow sparks for others
                const count = isEnemy ? 15 : 8;
                const speed = isEnemy ? 4 : 5;
                const p = new Particle(this.scene, hitPoint, color, count, speed);
                game.particlesList.push(p);
            } else {
                const p = new Particle(this.scene, hitPoint, 0xcccccc, 8, 3); // debris/concrete dust
                game.particlesList.push(p);
            }
            
            // Bullet Decal on walls/surfaces
            const decalGeo = new THREE.SphereGeometry(0.12, 8, 8);
            decalGeo.scale(1, 1, 0.1); // flatten
            const decalMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
            const decal = new THREE.Mesh(decalGeo, decalMat);
            decal.position.copy(hitPoint);
            
            if (firstHit.face) {
                const normal = firstHit.face.normal.clone().applyQuaternion(firstHit.object.quaternion);
                decal.lookAt(hitPoint.clone().add(normal));
            }
            game.scene.add(decal);
            setTimeout(() => game.scene.remove(decal), 5000); // clear after 5s
        }
        
        // Muzzle Flash
        const flashGeo = new THREE.CylinderGeometry(0.12, 0.02, 0.4, 8);
        flashGeo.rotateX(Math.PI / 2);
        const flashMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });
        const flash = new THREE.Mesh(flashGeo, flashMat);
        
        const barrelTip = new THREE.Vector3(0, 0.1, -0.6).applyMatrix4(this.gun.matrixWorld);
        flash.position.copy(barrelTip);
        // orient flash forward relative to camera/rifle direction
        flash.quaternion.copy(this.gun.quaternion).multiply(this.rightArm.quaternion).multiply(this.mesh.quaternion);
        this.scene.add(flash);
        setTimeout(() => this.scene.remove(flash), 40);
        
        // Trigger gun arm snap-recoil
        this.recoilOffset = 0.25;

        const tracerGeo = new THREE.BufferGeometry().setFromPoints([barrelTip, hitPoint]);
        const tracerMat = new THREE.LineBasicMaterial({ color: 0xffff33, transparent: true, opacity: 0.9 });
        const tracer = new THREE.Line(tracerGeo, tracerMat);
        this.scene.add(tracer);
        setTimeout(() => this.scene.remove(tracer), 40);
        
        if (hitEntity) {
            hitEntity.takeDamage(25, game);
            
            // Crime trigger: shooting a human triggers a wanted level!
            if (game && game.wantedLevel < 1) {
                game.addWantedLevel(1);
            }
            if (game && !hitEntity.active && game.wantedLevel < 2) {
                // killing triggers 2 stars!
                game.addWantedLevel(2);
            }
            // Shooting a cop or drone triggers 3 stars!
            const isCop = (hitEntity instanceof Enemy && hitEntity.speed === 6.5) || (hitEntity instanceof Drone);
            if (isCop && game && game.wantedLevel < 3) {
                game.addWantedLevel(3);
            }
        }
        
        // Trigger panic in pedestrians nearby
        if (game && game.pedestrians) {
            game.pedestrians.forEach(p => {
                if (p.active) {
                    const d = p.mesh.position.distanceTo(gunWorldPos);
                    if (d < 35) {
                        p.panic(gunWorldPos);
                    }
                }
            });
        }
    }

    updateCustomization(shirtColor, hairColor, pantsColor) {
        if (this.jacketMat) this.jacketMat.color.setHex(shirtColor);
        if (this.hairMat) this.hairMat.color.setHex(hairColor);
        if (this.tShirtMat) this.tShirtMat.color.setHex(pantsColor);
    }

    takeDamage(amount) {
        this.health -= amount;
        ui.updateHealth(this.health, this.maxHealth);
        ui.showDamage();
        audio.playImpactSound();
    }
}

export class Enemy {
    constructor(scene, position, type = 'normal') {
        this.scene = scene;
        this.active = true;
        this.type = type;
        
        this.mesh = new THREE.Group();
        this.mesh.userData.dynamic = true;
        
        // Colors & Materials
        const isBoss = (type === 'boss');
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xffccaa, roughness: 0.6 });
        
        // Cybernetic Syndicate armor styling
        const suitMat = new THREE.MeshStandardMaterial({ 
            color: isBoss ? 0xdddddd : 0x7a0016, // Crimson dark armor for thugs, white cyber-exosuit for boss
            metalness: 0.8,
            roughness: 0.2
        });
        const platesMat = new THREE.MeshStandardMaterial({ 
            color: isBoss ? 0xffd700 : 0x111111, // Gold plates for boss, matte black for thugs
            metalness: 0.9,
            roughness: 0.15
        });
        
        const visorMat = new THREE.MeshBasicMaterial({ color: 0xff0033 }); // glowing red laser visor
        const undersuitMat = new THREE.MeshStandardMaterial({ color: 0x151522, roughness: 0.85 }); // dark carbon suit
        const shoeMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 });
        const rimMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 1.0, roughness: 0.2 });
        
        // Head
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 16), skinMat);
        head.position.y = 1.65;
        head.castShadow = true;
        this.mesh.add(head);
        
        // Syndicate Red Visor
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.06), visorMat);
        visor.position.set(0, 1.68, -0.22);
        this.mesh.add(visor);
        
        if (isBoss) {
            // Boss gets a glowing holographic-like crown
            const crownMat = new THREE.MeshBasicMaterial({ color: 0xff9900 });
            const crown = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.03, 8, 12), crownMat);
            crown.rotation.x = Math.PI / 2;
            crown.position.set(0, 1.9, 0);
            this.mesh.add(crown);
            
            const necklaceMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.9 });
            const necklace = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 8, 16), necklaceMat);
            necklace.rotation.x = Math.PI / 2;
            necklace.position.set(0, 1.4, 0);
            this.mesh.add(necklace);
            
            // Giant gold shoulder armor plates
            const pauldronGeo = new THREE.SphereGeometry(0.18, 8, 8);
            const lPaul = new THREE.Mesh(pauldronGeo, platesMat);
            lPaul.position.set(-0.48, 1.35, 0);
            this.mesh.add(lPaul);
            const rPaul = new THREE.Mesh(pauldronGeo, platesMat);
            rPaul.position.set(0.48, 1.35, 0);
            this.mesh.add(rPaul);
            
        } else {
            // Thugs get a high-tech tactical helmet cap
            const helmGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.14, 12);
            const helm = new THREE.Mesh(helmGeo, platesMat);
            helm.position.set(0, 1.8, -0.02);
            this.mesh.add(helm);
        }
        
        // Torso with armor chest plate
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.8, 12), undersuitMat);
        torso.position.y = 1.05;
        torso.castShadow = true;
        this.mesh.add(torso);
        
        const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.08), suitMat);
        chestPlate.position.set(0, 1.15, -0.15);
        this.mesh.add(chestPlate);
        
        // Back-mounted Heavy Cyber Power Core / Rocket Launcher
        const launcherGroup = new THREE.Group();
        const launchTube = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.7, 8), platesMat);
        launchTube.rotation.x = -0.3; // pointing slightly up and over shoulder
        launchTube.position.set(0.2, 1.25, 0.22);
        launcherGroup.add(launchTube);
        
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.12, 8), suitMat);
        nozzle.rotation.x = -0.3;
        nozzle.position.set(0.2, 1.6, 0.1);
        launcherGroup.add(nozzle);
        
        const coreLaser = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), visorMat);
        coreLaser.position.set(0.2, 1.66, 0.08);
        launcherGroup.add(coreLaser);
        
        this.mesh.add(launcherGroup);
        
        // Neck
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.15, 8), skinMat);
        neck.position.y = 1.45;
        neck.castShadow = true;
        this.mesh.add(neck);
        
        // Arms
        const armGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.6, 8);
        
        this.leftArm = new THREE.Group();
        const lArmMesh = new THREE.Mesh(armGeo, suitMat);
        lArmMesh.position.y = -0.3;
        lArmMesh.castShadow = true;
        this.leftArm.add(lArmMesh);
        const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), skinMat);
        lHand.position.y = -0.62;
        this.leftArm.add(lHand);
        this.leftArm.position.set(-0.42, 1.35, 0);
        this.mesh.add(this.leftArm);
        
        this.rightArm = new THREE.Group();
        const rArmMesh = new THREE.Mesh(armGeo, suitMat);
        rArmMesh.position.y = -0.3;
        rArmMesh.castShadow = true;
        this.rightArm.add(rArmMesh);
        const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), skinMat);
        rHand.position.y = -0.62;
        this.rightArm.add(rHand);
        this.rightArm.position.set(0.42, 1.35, 0);
        this.mesh.add(this.rightArm);
        
        // Legs
        const legGeo = new THREE.CylinderGeometry(0.12, 0.1, 0.65, 8);
        
        this.leftLeg = new THREE.Group();
        const lLegMesh = new THREE.Mesh(legGeo, undersuitMat);
        lLegMesh.position.y = -0.325;
        lLegMesh.castShadow = true;
        this.leftLeg.add(lLegMesh);
        const lShoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.26), shoeMat);
        lShoe.position.set(0, -0.65, -0.06);
        this.leftLeg.add(lShoe);
        this.leftLeg.position.set(-0.16, 0.7, 0);
        this.mesh.add(this.leftLeg);
        
        this.rightLeg = new THREE.Group();
        const rLegMesh = new THREE.Mesh(legGeo, undersuitMat);
        rLegMesh.position.y = -0.325;
        rLegMesh.castShadow = true;
        this.rightLeg.add(rLegMesh);
        const rShoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.26), shoeMat);
        rShoe.position.set(0, -0.65, -0.06);
        this.rightLeg.add(rShoe);
        this.rightLeg.position.set(0.16, 0.7, 0);
        this.mesh.add(this.rightLeg);
        
        // Thug cyber blaster rifle attached to right arm
        this.gun = new THREE.Group();
        const gunMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.85, roughness: 0.25 });
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 8), gunMat);
        barrel.rotateX(Math.PI / 2);
        barrel.position.set(0, 0.05, -0.15);
        this.gun.add(barrel);
        
        // Glowing laser cylinder along rifle
        const cellMat = new THREE.MeshBasicMaterial({ color: 0xff0033 });
        const laserCore = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 8), cellMat);
        laserCore.rotateX(Math.PI / 2);
        laserCore.position.set(0, 0.05, -0.15);
        this.gun.add(laserCore);
        
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 0.08), gunMat);
        grip.position.set(0, -0.075, 0.05);
        grip.rotation.x = -0.15;
        this.gun.add(grip);
        
        this.gun.position.set(0, -0.62, -0.05);
        this.rightArm.add(this.gun);
        
        this.mesh.position.copy(position);
        this.scene.add(this.mesh);
        
        this.health = isBoss ? 300 : 50;
        this.maxHealth = this.health;
        this.speed = isBoss ? 7 : 5;
        this.lastAttackTime = 0;
        this.walkCycle = 0;
        
        // Cop AI states
        this.isCop = false;
        this.copState = 'patrol'; // 'patrol', 'investigate', 'chase', 'combat', 'arrest'
        this.patrolTimer = 0;
        this.patrolTarget = null;
        this.arrestTimer = 0;
    }

    update(delta, player, game) {
        if (!this.active || player.health <= 0) return;
        
        if (this.isCop) {
            this.updateCopAI(delta, player, game);
            return;
        }
        
        const dist = this.mesh.position.distanceTo(player.mesh.position);
        
        // Face the player
        this.mesh.lookAt(player.mesh.position);
        this.mesh.rotation.x = 0;
        this.mesh.rotation.z = 0;
        
        // Aim right arm towards player
        this.rightArm.rotation.x = -Math.PI / 2;
        
        // Chase/Shoot AI
        if (dist > 25 && dist < 45) {
            // Move towards player
            const dir = player.mesh.position.clone().sub(this.mesh.position).normalize();
            this.mesh.position.add(dir.multiplyScalar(this.speed * delta));
            this.mesh.position.y = 1; // keep on floor
            
            // Animate walk
            this.walkCycle += this.speed * delta * 2;
            this.leftLeg.rotation.x = Math.sin(this.walkCycle) * 0.4;
            this.rightLeg.rotation.x = Math.sin(this.walkCycle + Math.PI) * 0.4;
            this.leftArm.rotation.x = Math.sin(this.walkCycle + Math.PI) * 0.2;
        } else if (dist <= 25) {
            // Stop and shoot!
            this.leftLeg.rotation.x = 0;
            this.rightLeg.rotation.x = 0;
            this.leftArm.rotation.x = 0;
            
            const attackCooldown = this.type === 'boss' ? 0.8 : 1.8;
            if (game.currentTime - this.lastAttackTime > attackCooldown) {
                this.lastAttackTime = game.currentTime;
                this.shootPlayer(player, game);
            }
        } else {
            // Idle
            this.leftLeg.rotation.x = 0;
            this.rightLeg.rotation.x = 0;
            this.leftArm.rotation.x = 0;
        }
    }

    updateCopAI(delta, player, game) {
        if (!this.active || player.health <= 0) return;
        
        const playerPos = player.mesh.position;
        const dist = this.mesh.position.distanceTo(playerPos);
        const wantedLevel = game.wantedLevel;
        
        // State transitions
        if (wantedLevel === 0) {
            this.copState = 'patrol';
        } else {
            // Player is wanted
            if (dist < 45.0) {
                if (wantedLevel === 1) {
                    if (dist < 4.5) {
                        this.copState = 'arrest';
                    } else {
                        this.copState = 'chase';
                    }
                } else {
                    if (dist <= 25.0) {
                        this.copState = 'combat';
                    } else {
                        this.copState = 'chase';
                    }
                }
                if (!game.lastKnownPlayerPos) game.lastKnownPlayerPos = new THREE.Vector3();
                game.lastKnownPlayerPos.copy(playerPos);
            } else {
                this.copState = 'investigate';
            }
        }
        
        // Execute state actions
        if (this.copState === 'patrol') {
            this.speed = 2.5;
            this.leftLeg.rotation.x = 0;
            this.rightLeg.rotation.x = 0;
            this.leftArm.rotation.x = 0;
            this.rightArm.rotation.x = 0;
            
            this.patrolTimer -= delta;
            if (this.patrolTimer <= 0) {
                this.patrolTimer = Math.random() * 5 + 3;
                const angle = Math.random() * Math.PI * 2;
                const rDist = Math.random() * 15 + 5;
                this.patrolTarget = new THREE.Vector3(
                    this.mesh.position.x + Math.cos(angle) * rDist,
                    1.0,
                    this.mesh.position.z + Math.sin(angle) * rDist
                );
                if (game.isPositionInOcean(this.patrolTarget)) {
                    this.patrolTarget = null;
                }
            }
            
            if (this.patrolTarget) {
                this.mesh.lookAt(this.patrolTarget);
                this.mesh.rotation.x = 0;
                this.mesh.rotation.z = 0;
                const dir = this.patrolTarget.clone().sub(this.mesh.position).normalize();
                this.mesh.position.add(dir.multiplyScalar(this.speed * delta));
                this.mesh.position.y = 1;
                
                this.walkCycle += this.speed * delta * 2;
                this.leftLeg.rotation.x = Math.sin(this.walkCycle) * 0.4;
                this.rightLeg.rotation.x = Math.sin(this.walkCycle + Math.PI) * 0.4;
                this.leftArm.rotation.x = Math.sin(this.walkCycle + Math.PI) * 0.2;
                this.rightArm.rotation.x = Math.sin(this.walkCycle) * 0.2;
                
                if (this.mesh.position.distanceTo(this.patrolTarget) < 1.0) {
                    this.patrolTarget = null;
                }
            }
            
        } else if (this.copState === 'investigate') {
            this.speed = 4.0;
            const targetPos = game.lastKnownPlayerPos || new THREE.Vector3(0, 1.0, 0);
            this.mesh.lookAt(targetPos);
            this.mesh.rotation.x = 0;
            this.mesh.rotation.z = 0;
            
            const dir = targetPos.clone().sub(this.mesh.position).normalize();
            this.mesh.position.add(dir.multiplyScalar(this.speed * delta));
            this.mesh.position.y = 1;
            
            this.walkCycle += this.speed * delta * 2;
            this.leftLeg.rotation.x = Math.sin(this.walkCycle) * 0.4;
            this.rightLeg.rotation.x = Math.sin(this.walkCycle + Math.PI) * 0.4;
            this.leftArm.rotation.x = Math.sin(this.walkCycle + Math.PI) * 0.2;
            this.rightArm.rotation.x = Math.sin(this.walkCycle) * 0.2;
            
        } else if (this.copState === 'chase') {
            this.speed = 6.5;
            this.mesh.lookAt(playerPos);
            this.mesh.rotation.x = 0;
            this.mesh.rotation.z = 0;
            
            const dir = playerPos.clone().sub(this.mesh.position).normalize();
            this.mesh.position.add(dir.multiplyScalar(this.speed * delta));
            this.mesh.position.y = 1;
            
            this.walkCycle += this.speed * delta * 2;
            this.leftLeg.rotation.x = Math.sin(this.walkCycle) * 0.4;
            this.rightLeg.rotation.x = Math.sin(this.walkCycle + Math.PI) * 0.4;
            this.leftArm.rotation.x = Math.sin(this.walkCycle + Math.PI) * 0.2;
            this.rightArm.rotation.x = Math.sin(this.walkCycle) * 0.2;
            
        } else if (this.copState === 'combat') {
            this.mesh.lookAt(playerPos);
            this.mesh.rotation.x = 0;
            this.mesh.rotation.z = 0;
            this.rightArm.rotation.x = -Math.PI / 2;
            
            this.leftLeg.rotation.x = 0;
            this.rightLeg.rotation.x = 0;
            this.leftArm.rotation.x = 0;
            
            const attackCooldown = 1.2;
            if (game.currentTime - this.lastAttackTime > attackCooldown) {
                this.lastAttackTime = game.currentTime;
                this.shootPlayer(player, game);
            }
            
        } else if (this.copState === 'arrest') {
            this.mesh.lookAt(playerPos);
            this.mesh.rotation.x = 0;
            this.mesh.rotation.z = 0;
            
            this.leftLeg.rotation.x = 0;
            this.rightLeg.rotation.x = 0;
            this.leftArm.rotation.x = 0;
            this.rightArm.rotation.x = -Math.PI / 3;
            
            if (!this.lastArrestSpeechTime) this.lastArrestSpeechTime = 0;
            if (game.currentTime - this.lastArrestSpeechTime > 1.5) {
                this.lastArrestSpeechTime = game.currentTime;
                this.createSpeechBubble("FREEZE! BUSTED!");
            }
            
            this.arrestTimer += delta;
            if (this.arrestTimer > 1.5) {
                this.arrestTimer = 0;
                game.triggerArrest();
            }
        }
    }

    shootPlayer(player, game) {
        audio.playShootSound();
        
        const gunWorldPos = new THREE.Vector3();
        this.gun.getWorldPosition(gunWorldPos);
        
        const flashGeo = new THREE.CylinderGeometry(0.08, 0.02, 0.3, 8);
        flashGeo.rotateX(Math.PI / 2);
        const flashMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });
        const flash = new THREE.Mesh(flashGeo, flashMat);
        
        const barrelTip = new THREE.Vector3(0, 0.05, -0.4).applyMatrix4(this.gun.matrixWorld);
        flash.position.copy(barrelTip);
        flash.quaternion.copy(this.mesh.quaternion);
        this.scene.add(flash);
        setTimeout(() => this.scene.remove(flash), 40);
        
        const playerHeart = player.mesh.position.clone().add(new THREE.Vector3(0, 1.2, 0));
        const tracerGeo = new THREE.BufferGeometry().setFromPoints([barrelTip, playerHeart]);
        const tracerMat = new THREE.LineBasicMaterial({ color: 0xff3333, transparent: true, opacity: 0.8 });
        const tracer = new THREE.Line(tracerGeo, tracerMat);
        this.scene.add(tracer);
        setTimeout(() => this.scene.remove(tracer), 40);
        
        player.takeDamage(this.type === 'boss' ? 12 : 5);
        
        if (game.wantedLevel === 0) {
            game.addWantedLevel(1);
        }
    }

    takeDamage(amount, game) {
        if (!this.active) return;
        this.health -= amount;
        
        const oldEmissives = [];
        this.mesh.traverse(child => {
            if (child.isMesh && child.material) {
                if (child.material.emissive) {
                    oldEmissives.push({
                        mesh: child,
                        color: child.material.emissive.getHex(),
                        intensity: child.material.emissiveIntensity || 0
                    });
                    child.material.emissive.setHex(0xffffff);
                    child.material.emissiveIntensity = 2.0;
                }
            }
        });
        
        setTimeout(() => {
            if (this.active) {
                oldEmissives.forEach(item => {
                    item.mesh.material.emissive.setHex(item.color);
                    item.mesh.material.emissiveIntensity = item.intensity;
                });
            }
        }, 100);
        
        if (this.health <= 0) {
            this.die(game);
        }
    }

    die(game) {
        this.active = false;
        this.scene.remove(this.mesh);
        audio.playImpactSound();
        
        if (game) {
            const p = new Particle(this.scene, this.mesh.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 0x990000, 15, 4);
            game.particlesList.push(p);
            
            const minAmt = this.type === 'boss' ? 500 : 50;
            const maxAmt = this.type === 'boss' ? 1000 : 150;
            const dropAmt = Math.floor(Math.random() * (maxAmt - minAmt)) + minAmt;
            if (typeof game.spawnMoneyPickup === 'function') {
                game.spawnMoneyPickup(this.mesh.position, dropAmt);
            }
        }
    }
}

export class Vehicle {
    constructor(scene, position, isThief = false, type = 'car') {
        this.scene = scene;
        this.active = true;
        this.isThief = isThief;
        this.type = type;
        
        const group = new THREE.Group();
        this.mesh = group;
        this.mesh.userData.dynamic = true;
        
        // Define colors
        const bodyColors = {
            car: isThief ? 0xcc0000 : [0x0022aa, 0x111111, 0xffbb00, 0x008855, 0x440066][Math.floor(Math.random() * 5)],
            truck: [0xdddddd, 0x444444, 0x0055ff][Math.floor(Math.random() * 3)],
            bike: [0xff0055, 0x00fffc, 0x00ff00][Math.floor(Math.random() * 3)],
            police: 0x111111,
            taxi: 0xffcc00,
            ambulance: 0xffffff,
            sports: [0xff3300, 0x39ff14, 0xff00ff, 0x00ffff][Math.floor(Math.random() * 4)],
            suv: [0x225533, 0xffaa00, 0x444455, 0x7a0016][Math.floor(Math.random() * 4)]
        };
        const bodyColor = bodyColors[this.type] || 0x0022aa;
        
        // Use unique materials to prevent bleeding cracked window or color damage effects
        const bodyMat = new THREE.MeshStandardMaterial({ 
            color: bodyColor,
            metalness: (this.type === 'bike' || this.type === 'sports') ? 0.9 : (this.type === 'suv' ? 0.75 : 0.6),
            roughness: (this.type === 'sports') ? 0.1 : (this.type === 'suv' ? 0.2 : 0.3)
        });
        applyRimLighting(bodyMat, 0x00fffc, 1.2, 3.0);
        this.bodyMat = bodyMat;

        this.glassMat = new THREE.MeshStandardMaterial({ 
            color: 0x111111, 
            roughness: 0.1, 
            metalness: 0.9, 
            transparent: true, 
            opacity: 0.6 
        });
        const tireMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
        const rimMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 1.0, roughness: 0.2 });
        const hlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2 });
        const tlMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 2 });
        
        this.headlightMat = hlMat.clone();
        this.tailLightMat = tlMat.clone();
        this.wheels = [];
        this.hood = null;
        this.trunk = null;
        this.leftMirror = null;
        this.rightMirror = null;
        this.windshield = null;

        // Curved Sedan builder (shared by car, police, taxi)
        const buildCurvedSedan = (parentGroup, colorHex, isPolice = false, isTaxi = false) => {
            // Lower chassis (angled/curved front & rear bumper look)
            const chassisGeo = new THREE.BoxGeometry(2.0, 0.5, 4.6);
            const chassis = new THREE.Mesh(chassisGeo, this.bodyMat);
            chassis.position.y = 0.45;
            chassis.castShadow = true;
            parentGroup.add(chassis);
            
            // Curved wheel arches: Torus over each wheel
            const archMat = new THREE.MeshStandardMaterial({ color: isPolice ? 0x111111 : 0x222222, roughness: 0.8 });
            const wheelArchGeo = new THREE.TorusGeometry(0.52, 0.08, 8, 12, Math.PI);
            const archPositions = [
                [-1.01, 0.45, 1.6], [1.01, 0.45, 1.6],
                [-1.01, 0.45, -1.5], [1.01, 0.45, -1.5]
            ];
            archPositions.forEach(pos => {
                const arch = new THREE.Mesh(wheelArchGeo, archMat);
                arch.position.set(pos[0], pos[1], pos[2]);
                arch.rotation.y = pos[0] > 0 ? -Math.PI / 2 : Math.PI / 2;
                parentGroup.add(arch);
            });
            
            // Deformable Hood
            const hoodGeo = new THREE.BoxGeometry(1.86, 0.22, 1.35);
            this.hood = new THREE.Mesh(hoodGeo, this.bodyMat);
            this.hood.position.set(0, 0.76, -1.55);
            this.hood.castShadow = true;
            parentGroup.add(this.hood);
            
            // Deformable Trunk
            const trunkGeo = new THREE.BoxGeometry(1.86, 0.22, 1.05);
            this.trunk = new THREE.Mesh(trunkGeo, this.bodyMat);
            this.trunk.position.set(0, 0.76, 1.65);
            this.trunk.castShadow = true;
            parentGroup.add(this.trunk);
            
            // Rounded/Curved Roof Cabin
            const cabinGeo = new THREE.BoxGeometry(1.76, 0.65, 2.3);
            const cabin = new THREE.Mesh(cabinGeo, isPolice ? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }) : this.bodyMat);
            cabin.position.set(0, 1.05, 0.05);
            cabin.castShadow = true;
            parentGroup.add(cabin);
            
            // windshield
            const fGlass = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.65, 0.05), this.glassMat);
            fGlass.position.set(0, 1.05, -1.15);
            fGlass.rotation.x = 0.5; // Angled windshield
            parentGroup.add(fGlass);
            this.windshield = fGlass;
            
            const bGlass = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.65, 0.05), this.glassMat);
            bGlass.position.set(0, 1.05, 1.25);
            bGlass.rotation.x = -0.5; // Angled rear windshield
            parentGroup.add(bGlass);
            
            // Headlights (3D cylinders/blocks)
            const hl1 = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 12), this.headlightMat);
            hl1.rotateX(Math.PI / 2);
            hl1.position.set(-0.72, 0.58, -2.31);
            parentGroup.add(hl1);
            const hl2 = hl1.clone();
            hl2.position.set(0.72, 0.58, -2.31);
            parentGroup.add(hl2);
            
            // Tail lights (red rectangles)
            const tl1 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.15, 0.08), this.tailLightMat);
            tl1.position.set(-0.72, 0.58, 2.31);
            parentGroup.add(tl1);
            const tl2 = tl1.clone();
            tl2.position.set(0.72, 0.58, 2.31);
            parentGroup.add(tl2);
            
            // Side mirrors (Left/Right)
            const mirrorMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.5 });
            const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 1.0, roughness: 0.1 });
            
            const mirrorL = new THREE.Group();
            mirrorL.position.set(-1.05, 0.95, -0.9);
            const mirrorLBody = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 0.1), mirrorMat);
            const mirrorLGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.12), mirrorGlassMat);
            mirrorLGlass.position.set(0, 0, 0.051);
            mirrorLBody.add(mirrorLGlass);
            mirrorL.add(mirrorLBody);
            parentGroup.add(mirrorL);
            this.leftMirror = mirrorL;
            
            const mirrorR = new THREE.Group();
            mirrorR.position.set(1.05, 0.95, -0.9);
            const mirrorRBody = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 0.1), mirrorMat);
            const mirrorRGlass = mirrorLGlass.clone();
            mirrorRBody.add(mirrorRGlass);
            mirrorR.add(mirrorRBody);
            parentGroup.add(mirrorR);
            this.rightMirror = mirrorR;
        };

        const buildSportsCar = (parentGroup, colorHex) => {
            const bodyColorMat = new THREE.MeshPhysicalMaterial({
                color: colorHex,
                metalness: 0.95,
                roughness: 0.1,
                clearcoat: 1.0,
                clearcoatRoughness: 0.1
            });
            applyRimLighting(bodyColorMat, 0x00fffc, 1.5, 3.0);
            this.bodyMat = bodyColorMat; 
            
            const neonPurpleMat = new THREE.MeshBasicMaterial({ color: 0xbc00dd });
            const darkAccentMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 });
            const mirrorMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.2 });
            
            // Sleek tapered lower chassis
            const baseGeo = new THREE.BoxGeometry(2.1, 0.4, 4.8);
            const base = new THREE.Mesh(baseGeo, this.bodyMat);
            base.position.y = 0.35;
            base.castShadow = true;
            parentGroup.add(base);
            
            // Detailed Wheel Arches (sleek neon purple arcs)
            const wheelArchGeo = new THREE.TorusGeometry(0.54, 0.06, 8, 12, Math.PI);
            const archPositions = [
                [-1.06, 0.42, 1.5], [1.06, 0.42, 1.5],
                [-1.06, 0.42, -1.4], [1.06, 0.42, -1.4]
            ];
            archPositions.forEach(pos => {
                const arch = new THREE.Mesh(wheelArchGeo, neonPurpleMat);
                arch.position.set(pos[0], pos[1], pos[2]);
                arch.rotation.y = pos[0] > 0 ? -Math.PI / 2 : Math.PI / 2;
                parentGroup.add(arch);
            });
            
            // Deformable Hood (wedge sloped front)
            const hoodGeo = new THREE.BoxGeometry(1.9, 0.18, 1.4);
            this.hood = new THREE.Mesh(hoodGeo, this.bodyMat);
            this.hood.position.set(0, 0.58, -1.6);
            this.hood.rotation.x = 0.08; 
            this.hood.castShadow = true;
            parentGroup.add(this.hood);
            
            // Deformable Rear deck / Trunk
            const trunkGeo = new THREE.BoxGeometry(1.9, 0.18, 1.25);
            this.trunk = new THREE.Mesh(trunkGeo, this.bodyMat);
            this.trunk.position.set(0, 0.58, 1.65);
            this.trunk.castShadow = true;
            parentGroup.add(this.trunk);
            
            // Sleek Cabin
            const cabinGeo = new THREE.BoxGeometry(1.7, 0.5, 2.0);
            const cabin = new THREE.Mesh(cabinGeo, this.bodyMat);
            cabin.position.set(0, 0.85, -0.2);
            cabin.castShadow = true;
            parentGroup.add(cabin);
            
            // Windshield (heavy tilt)
            const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.65, 0.05), this.glassMat);
            windshield.position.set(0, 0.85, -1.25);
            windshield.rotation.x = 0.7; 
            parentGroup.add(windshield);
            this.windshield = windshield;
            
            const bGlass = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.65, 0.05), this.glassMat);
            bGlass.position.set(0, 0.85, 0.85);
            bGlass.rotation.x = -0.7;
            parentGroup.add(bGlass);
            
            // Headlights slots (horizontal bars)
            const hl1 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.15), this.headlightMat);
            hl1.position.set(-0.7, 0.42, -2.41);
            parentGroup.add(hl1);
            const hl2 = hl1.clone();
            hl2.position.set(0.7, 0.42, -2.41);
            parentGroup.add(hl2);
            
            // Taillights
            const tl1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.1), this.tailLightMat);
            tl1.position.set(-0.6, 0.45, 2.41);
            parentGroup.add(tl1);
            const tl2 = tl1.clone();
            tl2.position.set(0.6, 0.45, 2.41);
            parentGroup.add(tl2);
            
            // Dual Chrome Exhaust Pipes
            const exhaustGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.4, 12);
            exhaustGeo.rotateX(Math.PI / 2);
            const exhaustL = new THREE.Mesh(exhaustGeo, rimMat);
            exhaustL.position.set(-0.35, 0.24, 2.4);
            exhaustL.userData.isDetail = true;
            parentGroup.add(exhaustL);
            const exhaustR = exhaustL.clone();
            exhaustR.position.x = 0.35;
            exhaustR.userData.isDetail = true;
            parentGroup.add(exhaustR);
            
            // Glowing orange core inside exhaust
            const exCoreMat = new THREE.MeshBasicMaterial({ color: 0xff5500 });
            const exCoreL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8), exCoreMat);
            exCoreL.rotateX(Math.PI / 2);
            exCoreL.position.set(-0.35, 0.24, 2.61);
            exCoreL.userData.isDetail = true;
            parentGroup.add(exCoreL);
            const exCoreR = exCoreL.clone();
            exCoreR.position.x = 0.35;
            exCoreR.userData.isDetail = true;
            parentGroup.add(exCoreR);
            
            // Giant spoiler wing with side fins
            const spoilMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.9, roughness: 0.3 });
            const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 8), spoilMat);
            postL.position.set(-0.75, 0.7, 2.0);
            postL.userData.isDetail = true;
            parentGroup.add(postL);
            const postR = postL.clone();
            postR.position.x = 0.75;
            postR.userData.isDetail = true;
            parentGroup.add(postR);
            
            const wing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.5), spoilMat);
            wing.position.set(0, 0.92, 2.05);
            wing.rotation.x = 0.06;
            wing.userData.isDetail = true;
            parentGroup.add(wing);
            
            const sideFinL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.58), spoilMat);
            sideFinL.position.set(-1.1, 0.95, 2.05);
            sideFinL.userData.isDetail = true;
            parentGroup.add(sideFinL);
            const sideFinR = sideFinL.clone();
            sideFinR.position.x = 1.1;
            sideFinR.userData.isDetail = true;
            parentGroup.add(sideFinR);
            
            // Underglow neon plate (cyan)
            this.underglowMat = new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x00ffff, emissiveIntensity: 2.5 });
            const underglow = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.04, 3.6), this.underglowMat);
            underglow.position.set(0, 0.15, 0);
            underglow.userData.isDetail = true;
            parentGroup.add(underglow);
            
            // Side mirrors
            const mirrorL = new THREE.Group();
            mirrorL.position.set(-1.05, 0.8, -0.9);
            const mirrorLBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.1), mirrorMat);
            const mirrorLGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), rimMat);
            mirrorLGlass.position.set(0, 0, 0.051);
            mirrorLBody.add(mirrorLGlass);
            mirrorL.add(mirrorLBody);
            parentGroup.add(mirrorL);
            this.leftMirror = mirrorL;
            
            const mirrorR = new THREE.Group();
            mirrorR.position.set(1.05, 0.8, -0.9);
            const mirrorRBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.1), mirrorMat);
            const mirrorRGlass = mirrorLGlass.clone();
            mirrorRBody.add(mirrorRGlass);
            mirrorR.add(mirrorRBody);
            parentGroup.add(mirrorR);
            this.rightMirror = mirrorR;
        };

        const buildSUV = (parentGroup, colorHex) => {
            const bodyColorMat = new THREE.MeshStandardMaterial({
                color: colorHex,
                metalness: 0.75,
                roughness: 0.2
            });
            applyRimLighting(bodyColorMat, 0x00fffc, 1.2, 3.0);
            this.bodyMat = bodyColorMat;
            
            const darkAccentMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6 });
            const neonCyanMat = new THREE.MeshBasicMaterial({ color: 0x00fffc });
            
            // High offroad chassis
            const baseGeo = new THREE.BoxGeometry(2.3, 0.75, 5.0);
            const base = new THREE.Mesh(baseGeo, this.bodyMat);
            base.position.y = 0.65;
            base.castShadow = true;
            parentGroup.add(base);
            
            // Rugged Torus Wheel Arches
            const wheelArchGeo = new THREE.TorusGeometry(0.66, 0.1, 8, 12, Math.PI);
            const archPositions = [
                [-1.16, 0.55, 1.5], [1.16, 0.55, 1.5],
                [-1.16, 0.55, -1.4], [1.16, 0.55, -1.4]
            ];
            archPositions.forEach(pos => {
                const arch = new THREE.Mesh(wheelArchGeo, darkAccentMat);
                arch.position.set(pos[0], pos[1], pos[2]);
                arch.rotation.y = pos[0] > 0 ? -Math.PI / 2 : Math.PI / 2;
                parentGroup.add(arch);
            });
            
            // Deformable Hood
            const hoodGeo = new THREE.BoxGeometry(2.1, 0.3, 1.35);
            this.hood = new THREE.Mesh(hoodGeo, this.bodyMat);
            this.hood.position.set(0, 0.85, -1.6);
            this.hood.castShadow = true;
            parentGroup.add(this.hood);
            
            // Deformable Trunk/Rear Gate
            const trunkGeo = new THREE.BoxGeometry(2.1, 0.7, 0.3);
            this.trunk = new THREE.Mesh(trunkGeo, this.bodyMat);
            this.trunk.position.set(0, 1.25, 2.2);
            this.trunk.castShadow = true;
            parentGroup.add(this.trunk);
            
            // Cabin (tall box)
            const cabinGeo = new THREE.BoxGeometry(2.0, 0.75, 2.6);
            const cabin = new THREE.Mesh(cabinGeo, this.bodyMat);
            cabin.position.set(0, 1.35, 0.2);
            cabin.castShadow = true;
            parentGroup.add(cabin);
            
            // Windshield
            const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.7, 0.05), this.glassMat);
            windshield.position.set(0, 1.35, -1.15);
            windshield.rotation.x = 0.45;
            parentGroup.add(windshield);
            this.windshield = windshield;
            
            const bGlass = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.7, 0.05), this.glassMat);
            bGlass.position.set(0, 1.35, 1.55);
            bGlass.rotation.x = -0.45;
            parentGroup.add(bGlass);
            
            // Roof-mounted cargo rack
            const rackMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.9, roughness: 0.2 });
            const rack = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 2.2), rackMat);
            rack.position.set(0, 1.85, 0.2);
            rack.userData.isDetail = true;
            parentGroup.add(rack);
            
            // Rugged bull-bars / brush guard in front
            const bullbar = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 0.15), darkAccentMat);
            bullbar.position.set(0, 0.7, -2.55);
            bullbar.userData.isDetail = true;
            parentGroup.add(bullbar);
            
            // Headlights & Tail lights
            const hl1 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.25, 0.1), this.headlightMat);
            hl1.position.set(-0.8, 0.7, -2.51);
            parentGroup.add(hl1);
            const hl2 = hl1.clone();
            hl2.position.set(0.8, 0.7, -2.51);
            parentGroup.add(hl2);
            
            const tl1 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.2, 0.1), this.tailLightMat);
            tl1.position.set(-0.8, 0.7, 2.51);
            parentGroup.add(tl1);
            const tl2 = tl1.clone();
            tl2.position.set(0.8, 0.7, 2.51);
            parentGroup.add(tl2);
            
            // Offroad roof light bars
            this.roofLightMat = new THREE.MeshStandardMaterial({ color: 0xffffcc, emissive: 0xffffcc, emissiveIntensity: 2.0 });
            for (let rx = -0.6; rx <= 0.6; rx += 0.4) {
                const offroadLight = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 8), this.roofLightMat);
                offroadLight.rotateX(Math.PI / 2);
                offroadLight.position.set(rx, 1.95, -1.22);
                offroadLight.userData.isDetail = true;
                parentGroup.add(offroadLight);
            }
            
            // Side mirrors (rugged)
            const mirrorMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.5 });
            const mirrorL = new THREE.Group();
            mirrorL.position.set(-1.15, 1.15, -0.9);
            const mirrorLBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.1), mirrorMat);
            const mirrorLGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.14), new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 1.0 }));
            mirrorLGlass.position.set(0, 0, 0.051);
            mirrorLBody.add(mirrorLGlass);
            mirrorL.add(mirrorLBody);
            parentGroup.add(mirrorL);
            this.leftMirror = mirrorL;
            
            const mirrorR = new THREE.Group();
            mirrorR.position.set(1.15, 1.15, -0.9);
            const mirrorRBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.1), mirrorMat);
            const mirrorRGlass = mirrorLGlass.clone();
            mirrorRBody.add(mirrorRGlass);
            mirrorR.add(mirrorRBody);
            parentGroup.add(mirrorR);
            this.rightMirror = mirrorR;
        };

        // Build Custom Geometries for all Vehicle Types
        if (this.type === 'truck') {
            const cabGeo = new THREE.BoxGeometry(2.2, 1.4, 1.8);
            const cab = new THREE.Mesh(cabGeo, this.bodyMat);
            cab.position.set(0, 0.9, -1.5);
            cab.castShadow = true;
            group.add(cab);
            
            const fGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.8), this.glassMat);
            fGlass.position.set(0, 1.1, -2.41);
            group.add(fGlass);
            this.windshield = fGlass;

            const cargoGeo = new THREE.BoxGeometry(2.4, 2.0, 3.8);
            const cargoMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.8, metalness: 0.3 });
            const cargo = new THREE.Mesh(cargoGeo, cargoMat);
            cargo.position.set(0, 1.2, 1.2);
            cargo.castShadow = true;
            group.add(cargo);
            
            const hl1 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.1), this.headlightMat);
            hl1.position.set(-0.8, 0.5, -2.41);
            group.add(hl1);
            const hl2 = hl1.clone();
            hl2.position.set(0.8, 0.5, -2.41);
            group.add(hl2);
            
            const tl1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.1), this.tailLightMat);
            tl1.position.set(-0.9, 0.4, 3.11);
            group.add(tl1);
            const tl2 = tl1.clone();
            tl2.position.set(0.9, 0.4, 3.11);
            group.add(tl2);
            
            const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.4, 16);
            wheelGeo.rotateZ(Math.PI / 2);
            
            const wheelPositions = [
                [-1.1, 0.55, -1.2], [1.1, 0.55, -1.2],
                [-1.2, 0.55, 1.2], [1.2, 0.55, 1.2],
                [-1.2, 0.55, 2.2], [1.2, 0.55, 2.2]
            ];
            
            wheelPositions.forEach((pos, i) => {
                const wGroup = new THREE.Group();
                const tire = new THREE.Mesh(wheelGeo, tireMat);
                const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.42, 8), rimMat);
                rim.rotateZ(Math.PI / 2);
                wGroup.add(tire);
                wGroup.add(rim);
                wGroup.position.set(...pos);
                group.add(wGroup);
                if (i < 2) this.wheels.push(wGroup);
            });
            
            this.maxSpeed = 24;
            this.acceleration = 12;
            this.health = 250;
            
        } else if (this.type === 'bike') {
            const frameGroup = new THREE.Group();
            
            // Sleek aerodynamic chassis
            const chassisGeo = new THREE.BoxGeometry(0.3, 0.5, 1.8);
            const chassis = new THREE.Mesh(chassisGeo, this.bodyMat);
            chassis.position.y = 0.55;
            chassis.castShadow = true;
            frameGroup.add(chassis);
            
            // Neon glowing engine core under the frame
            const engineGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.5, 8);
            engineGeo.rotateX(Math.PI / 2);
            const engineMat = new THREE.MeshStandardMaterial({ color: 0x00fffc, emissive: 0x00fffc, emissiveIntensity: 2.0 });
            const engine = new THREE.Mesh(engineGeo, engineMat);
            engine.position.set(0, 0.4, 0.1);
            frameGroup.add(engine);
            
            // Carbon fiber seat
            const seatGeo = new THREE.BoxGeometry(0.26, 0.12, 0.6);
            const seatMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.95 });
            const seat = new THREE.Mesh(seatGeo, seatMat);
            seat.position.set(0, 0.72, 0.1);
            frameGroup.add(seat);
            
            // Dynamic front fork steering handles
            this.forkGroup = new THREE.Group();
            this.forkGroup.position.set(0, 0.45, -0.85); 
            
            const handlePole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 8), rimMat);
            handlePole.position.y = 0.55;
            handlePole.rotation.x = -0.3; 
            this.forkGroup.add(handlePole);
            
            const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 8), rimMat);
            handlebar.rotateZ(Math.PI / 2);
            handlebar.position.set(0, 0.95, -0.15);
            this.forkGroup.add(handlebar);
            
            const gripGeo = new THREE.BoxGeometry(0.08, 0.08, 0.15);
            const lGrip = new THREE.Mesh(gripGeo, seatMat);
            lGrip.position.set(-0.4, 0.95, -0.15);
            this.forkGroup.add(lGrip);
            const rGrip = lGrip.clone();
            rGrip.position.x = 0.4;
            this.forkGroup.add(rGrip);
            
            // Side mirrors on motorcycle
            const bikeMirrorMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.8 });
            const bMirrorL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), bikeMirrorMat);
            bMirrorL.position.set(-0.35, 1.1, -0.15);
            this.forkGroup.add(bMirrorL);
            this.leftMirror = bMirrorL;
            
            const bMirrorR = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), bikeMirrorMat);
            bMirrorR.position.set(0.35, 1.1, -0.15);
            this.forkGroup.add(bMirrorR);
            this.rightMirror = bMirrorR;
            
            // Glowing neon front headlight
            const hl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.12), this.headlightMat);
            hl.position.set(0, 0.78, -0.1);
            this.forkGroup.add(hl);
            
            // Front Wheel
            const wGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.25, 16);
            wGeo.rotateZ(Math.PI / 2);
            const frontWheelGroup = new THREE.Group();
            frontWheelGroup.add(new THREE.Mesh(wGeo, tireMat));
            frontWheelGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.27, 8), rimMat));
            
            // Front neon wheel ring
            const wheelNeonMat = new THREE.MeshBasicMaterial({ color: 0x00fffc });
            const frontNeonRing = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 8, 16), wheelNeonMat);
            frontNeonRing.rotation.y = Math.PI / 2;
            frontWheelGroup.add(frontNeonRing);
            
            frontWheelGroup.position.set(0, 0, 0); 
            this.forkGroup.add(frontWheelGroup);
            
            frameGroup.add(this.forkGroup);
            this.wheels.push(this.forkGroup); 
            
            // Rear Wheel (static relative to chassis)
            const w2 = new THREE.Group();
            w2.add(new THREE.Mesh(wGeo, tireMat));
            w2.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.27, 8), rimMat));
            
            const rearNeonRing = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 8, 16), wheelNeonMat);
            rearNeonRing.rotation.y = Math.PI / 2;
            w2.add(rearNeonRing);
            
            w2.position.set(0, 0.45, 0.85);
            frameGroup.add(w2);
            
            // Rear tail light & plate
            const tl = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.08), this.tailLightMat);
            tl.position.set(0, 0.7, 0.95);
            frameGroup.add(tl);
            
            group.add(frameGroup);
            
            this.maxSpeed = 96;
            this.acceleration = 65;
            this.health = 75;
            
        } else if (this.type === 'ambulance') {
            const chassisGeo = new THREE.BoxGeometry(2.1, 0.6, 5.0);
            const chassis = new THREE.Mesh(chassisGeo, this.bodyMat);
            chassis.position.y = 0.5;
            chassis.castShadow = true;
            group.add(chassis);
            
            const cabinGeo = new THREE.BoxGeometry(1.9, 0.8, 1.8);
            const cabin = new THREE.Mesh(cabinGeo, this.bodyMat);
            cabin.position.set(0, 1.2, -1.5);
            cabin.castShadow = true;
            group.add(cabin);
            
            const fGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.6), this.glassMat);
            fGlass.position.set(0, 1.25, -2.41);
            group.add(fGlass);
            this.windshield = fGlass;
            
            const ambCabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.6, 3.2), this.bodyMat);
            ambCabin.position.set(0, 1.6, 0.8);
            ambCabin.castShadow = true;
            group.add(ambCabin);
            
            const crossMat = new THREE.MeshStandardMaterial({ color: 0xff0000, roughness: 0.5 });
            
            const crossVL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.8, 0.2), crossMat);
            crossVL.position.set(-1.06, 1.6, 0.8);
            crossVL.userData.isDetail = true;
            group.add(crossVL);
            const crossHL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 0.8), crossMat);
            crossHL.position.set(-1.06, 1.6, 0.8);
            crossHL.userData.isDetail = true;
            group.add(crossHL);
            
            const crossVR = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.8, 0.2), crossMat);
            crossVR.position.set(1.06, 1.6, 0.8);
            crossVR.userData.isDetail = true;
            group.add(crossVR);
            const crossHR = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 0.8), crossMat);
            crossHR.position.set(1.06, 1.6, 0.8);
            crossHR.userData.isDetail = true;
            group.add(crossHR);
            
            const hl1 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.2, 0.1), this.headlightMat);
            hl1.position.set(-0.7, 0.7, -2.41);
            group.add(hl1);
            const hl2 = hl1.clone();
            hl2.position.set(0.7, 0.7, -2.41);
            group.add(hl2);
            
            const tl1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.1), this.tailLightMat);
            tl1.position.set(-0.7, 0.6, 2.41);
            group.add(tl1);
            const tl2 = tl1.clone();
            tl2.position.set(0.7, 0.6, 2.41);
            group.add(tl2);
            
            this.sirenLeftMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 2.0 });
            this.sirenRightMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 2.0 });
            this.sirenLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 8), this.sirenLeftMat);
            this.sirenLeft.position.set(-0.5, 2.5, 0.8);
            group.add(this.sirenLeft);
            this.sirenRight = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 8), this.sirenRightMat);
            this.sirenRight.position.set(0.5, 2.5, 0.8);
            group.add(this.sirenRight);
            
            const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.35, 16);
            wheelGeo.rotateZ(Math.PI / 2);
            
            const positions = [
                [-1.05, 0.45, 1.6], [1.05, 0.45, 1.6],
                [-1.05, 0.45, -1.5], [1.05, 0.45, -1.5]
            ];
            positions.forEach((pos, i) => {
                const wheelGroup = new THREE.Group();
                const tire = new THREE.Mesh(wheelGeo, tireMat);
                const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.37, 8), rimMat);
                rim.rotateZ(Math.PI / 2);
                wheelGroup.add(tire);
                wheelGroup.add(rim);
                wheelGroup.position.set(...pos);
                group.add(wheelGroup);
                if (i >= 2) this.wheels.push(wheelGroup);
            });
            
            this.maxSpeed = 28;
            this.acceleration = 12;
            this.health = 200;
            
        } else if (this.type === 'police') {
            buildCurvedSedan(group, 0x111111, true, false);
            
            this.sirenLeftMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 2.0 });
            this.sirenRightMat = new THREE.MeshStandardMaterial({ color: 0x0000ff, emissive: 0x0000ff, emissiveIntensity: 2.0 });
            
            const sirenBase = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.2), rimMat);
            sirenBase.position.set(0, 1.45, 0.05); 
            sirenBase.userData.isDetail = true;
            group.add(sirenBase);
            
            this.sirenLeft = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.16), this.sirenLeftMat);
            this.sirenLeft.position.set(-0.3, 1.55, 0.05);
            group.add(this.sirenLeft);
            
            this.sirenRight = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.16), this.sirenRightMat);
            this.sirenRight.position.set(0.3, 1.55, 0.05);
            group.add(this.sirenRight);
            
            const barMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.9, roughness: 0.1 });
            const barV1 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 8), barMat);
            barV1.position.set(-0.4, 0.5, -2.35);
            barV1.userData.isDetail = true;
            group.add(barV1);
            const barV2 = barV1.clone();
            barV2.position.set(0.4, 0.5, -2.35);
            barV2.userData.isDetail = true;
            group.add(barV2);
            const barH = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.08), barMat);
            barH.position.set(0, 0.6, -2.37);
            barH.userData.isDetail = true;
            group.add(barH);
            
            const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 16);
            wheelGeo.rotateZ(Math.PI / 2);
            const positions = [
                [-1.0, 0.4, 1.6], [1.0, 0.4, 1.6],
                [-1.0, 0.4, -1.5], [1.0, 0.4, -1.5]
            ];
            positions.forEach((pos, i) => {
                const wheelGroup = new THREE.Group();
                const tire = new THREE.Mesh(wheelGeo, tireMat);
                const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 8), rimMat);
                rim.rotateZ(Math.PI / 2);
                wheelGroup.add(tire);
                wheelGroup.add(rim);
                wheelGroup.position.set(...pos);
                group.add(wheelGroup);
                if (i >= 2) this.wheels.push(wheelGroup); 
            });
            
            this.maxSpeed = 40;
            this.acceleration = 22;
            this.health = 150;
            
        } else if (this.type === 'taxi') {
            buildCurvedSedan(group, 0xffcc00, false, true);
            
            const signMat = new THREE.MeshStandardMaterial({ color: 0xffcc00, emissive: 0xffcc00, emissiveIntensity: 1.0 });
            const taxiSign = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.25, 0.25), signMat);
            taxiSign.position.set(0, 1.48, 0.05); 
            taxiSign.userData.isDetail = true;
            group.add(taxiSign);
            
            const signTextMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
            const taxiTextL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.02), signTextMat);
            taxiTextL.position.set(0, 1.48, 0.18);
            taxiTextL.userData.isDetail = true;
            group.add(taxiTextL);
            
            const checkMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
            for (let cz = -1.8; cz <= 1.8; cz += 0.8) {
                const cBoxL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.3), checkMat);
                cBoxL.position.set(-1.01, 0.5, cz);
                cBoxL.userData.isDetail = true;
                group.add(cBoxL);
                const cBoxR = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.3), checkMat);
                cBoxR.position.set(1.01, 0.5, cz);
                cBoxR.userData.isDetail = true;
                group.add(cBoxR);
            }
            
            const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 16);
            wheelGeo.rotateZ(Math.PI / 2);
            const positions = [
                [-1.0, 0.4, 1.6], [1.0, 0.4, 1.6],
                [-1.0, 0.4, -1.5], [1.0, 0.4, -1.5]
            ];
            positions.forEach((pos, i) => {
                const wheelGroup = new THREE.Group();
                const tire = new THREE.Mesh(wheelGeo, tireMat);
                const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 8), rimMat);
                rim.rotateZ(Math.PI / 2);
                wheelGroup.add(tire);
                wheelGroup.add(rim);
                wheelGroup.position.set(...pos);
                group.add(wheelGroup);
                if (i >= 2) this.wheels.push(wheelGroup); 
            });
            
            this.maxSpeed = 32;
            this.acceleration = 15;
            this.health = 100;
            
        } else if (this.type === 'sports') {
            buildSportsCar(group, bodyColor);
            
            const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 16);
            wheelGeo.rotateZ(Math.PI / 2);
            const positions = [
                [-1.05, 0.42, 1.5], [1.05, 0.42, 1.5],
                [-1.05, 0.42, -1.4], [1.05, 0.42, -1.4]
            ];
            const neonPurpleMat = new THREE.MeshBasicMaterial({ color: 0xbc00dd });
            positions.forEach((pos, i) => {
                const wheelGroup = new THREE.Group();
                const tire = new THREE.Mesh(wheelGeo, tireMat);
                const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.34, 8), rimMat);
                rim.rotateZ(Math.PI / 2);
                wheelGroup.add(tire);
                wheelGroup.add(rim);
                
                const wheelNeon = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.02, 8, 16), neonPurpleMat);
                wheelNeon.rotation.y = Math.PI / 2;
                wheelGroup.add(wheelNeon);
                
                wheelGroup.position.set(...pos);
                group.add(wheelGroup);
                if (i >= 2) this.wheels.push(wheelGroup); 
            });
            
            this.maxSpeed = 175;
            this.acceleration = 90;
            this.health = 100;
            
        } else if (this.type === 'suv') {
            buildSUV(group, bodyColor);
            
            const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.45, 16);
            wheelGeo.rotateZ(Math.PI / 2);
            const positions = [
                [-1.15, 0.55, 1.5], [1.15, 0.55, 1.5],
                [-1.15, 0.55, -1.4], [1.15, 0.55, -1.4]
            ];
            const neonCyanMat = new THREE.MeshBasicMaterial({ color: 0x00fffc });
            positions.forEach((pos, i) => {
                const wheelGroup = new THREE.Group();
                const tire = new THREE.Mesh(wheelGeo, tireMat);
                const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.47, 8), rimMat);
                rim.rotateZ(Math.PI / 2);
                wheelGroup.add(tire);
                wheelGroup.add(rim);
                
                const wheelNeon = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.02, 8, 16), neonCyanMat);
                wheelNeon.rotation.y = Math.PI / 2;
                wheelGroup.add(wheelNeon);
                
                wheelGroup.position.set(...pos);
                group.add(wheelGroup);
                if (i >= 2) this.wheels.push(wheelGroup); 
            });
            
            this.maxSpeed = 33;
            this.acceleration = 16;
            this.health = 180;
            
        } else {
            buildCurvedSedan(group, bodyColor, false, false);
            
            const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 16);
            wheelGeo.rotateZ(Math.PI / 2);
            const positions = [
                [-1.0, 0.4, 1.6], [1.0, 0.4, 1.6],
                [-1.0, 0.4, -1.5], [1.0, 0.4, -1.5]
            ];
            positions.forEach((pos, i) => {
                const wheelGroup = new THREE.Group();
                const tire = new THREE.Mesh(wheelGeo, tireMat);
                const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 8), rimMat);
                rim.rotateZ(Math.PI / 2);
                wheelGroup.add(tire);
                wheelGroup.add(rim);
                wheelGroup.position.set(...pos);
                group.add(wheelGroup);
                if (i >= 2) this.wheels.push(wheelGroup); 
            });
            
            this.maxSpeed = 35;
            this.acceleration = 16;
            this.health = 100;
        }


        // Add rear-view mirrors (thin boxes on cylinders) for all passenger vehicles (except bike/truck)
        if (this.type !== 'bike' && this.type !== 'truck') {
            const mirrorMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.5 });
            const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 1.0, roughness: 0.1 });
            
            // Left Mirror
            const lMirrorPole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), rimMat);
            lMirrorPole.position.set(-1.05, 1.0, -0.6);
            lMirrorPole.rotation.z = Math.PI / 3;
            lMirrorPole.userData.isDetail = true;
            group.add(lMirrorPole);
            const lMirror = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.28), mirrorMat);
            lMirror.position.set(-1.2, 1.15, -0.6);
            lMirror.userData.isDetail = true;
            group.add(lMirror);
            const lMirrorG = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.16), mirrorGlassMat);
            lMirrorG.position.set(-1.25, 1.15, -0.6);
            lMirrorG.rotation.y = -Math.PI / 2;
            lMirrorG.userData.isDetail = true;
            group.add(lMirrorG);
            
            // Right Mirror
            const rMirrorPole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), rimMat);
            rMirrorPole.position.set(1.05, 1.0, -0.6);
            rMirrorPole.rotation.z = -Math.PI / 3;
            rMirrorPole.userData.isDetail = true;
            group.add(rMirrorPole);
            const rMirror = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.28), mirrorMat);
            rMirror.position.set(1.2, 1.15, -0.6);
            rMirror.userData.isDetail = true;
            group.add(rMirror);
            const rMirrorG = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.16), mirrorGlassMat);
            rMirrorG.position.set(1.25, 1.15, -0.6);
            rMirrorG.rotation.y = Math.PI / 2;
            rMirrorG.userData.isDetail = true;
            group.add(rMirrorG);
        }

        // Move all generated models to visualGroup for suspension tilt/roll
        this.visualGroup = new THREE.Group();
        while (group.children.length > 0) {
            this.visualGroup.add(group.children[0]);
        }
        group.add(this.visualGroup);

        group.position.copy(position);
        this.scene.add(this.mesh);
        this.mesh.userData = { entity: this };
        
        this.velocity = 0;
        this.steerAngle = 0;
        this.maxHealth = this.health;
        this.hasDriver = false;
        
        // Waypoints loop
        this.waypoints = [];
        this.currentWaypoint = 0;
    }

    spawnDriver() {
        if (this.hasDriver) return;
        this.hasDriver = true;
        
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xffccaa, roughness: 0.6 });
        const shirtMat = new THREE.MeshStandardMaterial({ color: 0xff5500, roughness: 0.8 });
        
        this.driverGroup = new THREE.Group();
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.35), skinMat);
        head.position.y = 1.1;
        
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.25), shirtMat);
        torso.position.y = 0.6;
        
        this.driverGroup.add(head);
        this.driverGroup.add(torso);
        
        if (this.type === 'bike') {
            this.driverGroup.position.set(0, 0.2, 0);
        } else {
            this.driverGroup.position.set(-0.4, 0.3, -0.1);
        }
        
        this.visualGroup.add(this.driverGroup);
    }

    removeDriver() {
        if (this.driverGroup) {
            this.visualGroup.remove(this.driverGroup);
            this.driverGroup = null;
        }
        this.hasDriver = false;
    }

    getRandomIntersection(game) {
        const rx = Math.floor(Math.random() * 32) - 16;
        const rz = Math.floor(Math.random() * 25) - 16;
        return new THREE.Vector3(rx * 80 + 40, 0, rz * 80 + 40);
    }

    getAdjacentIntersection(game) {
        const px = this.mesh.position.x;
        const pz = this.mesh.position.z;
        
        // Find closest intersection grid coordinates
        const gridX = Math.round((px - 40) / 80);
        const gridZ = Math.round((pz - 40) / 80);
        
        // Potential directions: North, South, East, West
        const dirs = [
            { x: 0, z: -1 }, // North
            { x: 0, z: 1 },  // South
            { x: 1, z: 0 },  // East
            { x: -1, z: 0 }  // West
        ];
        
        // Filter out directions that go into the Ocean (z > 8, so gridZ > 7) and restrict river crossings (gridX === 8) to the bridge (gridZ === 0)
        const validDirs = dirs.filter(d => {
            const nz = gridZ + d.z;
            const nx = gridX + d.x;
            
            // Limit within grid boundaries
            if (!(nz >= -16 && nz <= 8 && nx >= -16 && nx <= 15)) return false;
            
            // River channel is at column 8. You can only enter it at the bridge block (gridZ = 0)
            if (nx === 8) {
                if (nz !== 0) return false;
            }
            
            // If currently on the bridge, can only travel East/West (cannot move North/South into water)
            if (gridX === 8 && d.z !== 0) {
                return false;
            }
            
            return true;
        });
        
        const dir = validDirs.length > 0 ? validDirs[Math.floor(Math.random() * validDirs.length)] : dirs[0];
        
        const nextGridX = gridX + dir.x;
        const nextGridZ = gridZ + dir.z;
        
        return new THREE.Vector3(nextGridX * 80 + 40, 0, nextGridZ * 80 + 40);
    }

    getLaneOffsetTarget(target) {
        const offsetTarget = target.clone();
        const dir = target.clone().sub(this.mesh.position).normalize();
        
        if (Math.abs(dir.x) > Math.abs(dir.z)) {
            // Travelling horizontally (East/West)
            if (dir.x > 0) {
                offsetTarget.z += 4.5; // Offset South
            } else {
                offsetTarget.z -= 4.5; // Offset North
            }
        } else {
            // Travelling vertically (North/South)
            if (dir.z > 0) {
                offsetTarget.x -= 4.5; // Offset West
            } else {
                offsetTarget.x += 4.5; // Offset East
            }
        }
        return offsetTarget;
    }

    updateLOD(isFar) {
        if (this.driverGroup) {
            this.driverGroup.visible = !isFar;
        }
        if (this.sirenLeft) this.sirenLeft.visible = !isFar;
        if (this.sirenRight) this.sirenRight.visible = !isFar;
        
        if (this.visualGroup) {
            this.visualGroup.children.forEach(child => {
                if (child.userData && child.userData.isDetail) {
                    child.visible = !isFar;
                }
            });
        }
    }

    update(delta, player, input, isPlayerDriving, game) {
        if (!this.active) return;
        
        const forwardDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.mesh.quaternion);
        let isBraking = false;
        
        if (isPlayerDriving) {
            // Player controls
            let accelInput = 0;
            if (input.keys.forward) {
                this.velocity += this.acceleration * delta;
                accelInput = 1;
            } else if (input.keys.backward) {
                accelInput = -1;
                if (this.velocity > 0) {
                    isBraking = true;
                    this.velocity -= this.acceleration * 3.0 * delta; // 3x braking force
                } else {
                    this.velocity -= this.acceleration * 0.8 * delta; // reverse
                }
            } else {
                this.velocity *= 0.95;
            }
            
            const steerSpeed = (this.type === 'bike' ? 4.5 : 3.8) * delta;
            this.steerAngle = 0;
            if (input.keys.left) {
                this.mesh.rotation.y += steerSpeed * (this.velocity >= 0 ? 1 : -1);
                this.steerAngle = 0.45;
            }
            if (input.keys.right) {
                this.mesh.rotation.y -= steerSpeed * (this.velocity >= 0 ? 1 : -1);
                this.steerAngle = -0.45;
            }
            
            this.velocity = Math.max(-25, Math.min(this.maxSpeed, this.velocity));
            
            audio.startEngineSound();
            audio.updateEngineSound(Math.abs(this.velocity) / this.maxSpeed);
            
            this.wheels.forEach(w => w.rotation.y = this.steerAngle);
            
            // Speed effects: Dynamic FOV & Camera Shake
            const speedRatio = Math.abs(this.velocity) / this.maxSpeed;
            const targetFov = THREE.MathUtils.lerp(75, 95, speedRatio);
            player.camera.fov = THREE.MathUtils.lerp(player.camera.fov, targetFov, 6 * delta);
            player.camera.updateProjectionMatrix();

            const camBack = 8.5 + speedRatio * 4.0;
            const camUp = 4.5 + speedRatio * 1.5;
            const offset = new THREE.Vector3(0, camUp, camBack).applyMatrix4(this.mesh.matrixWorld);
            
            // Raycast check to avoid vehicle camera clipping through building boxes
            const vehicleCenter = this.mesh.position.clone().add(new THREE.Vector3(0, 1.5, 0));
            const rayDir = offset.clone().sub(vehicleCenter);
            const rayLength = rayDir.length();
            rayDir.normalize();
            
            let closestHitDist = rayLength;
            const tempRay = new THREE.Ray(vehicleCenter, rayDir);
            const hitPoint = new THREE.Vector3();
            
            if (game && game.colliderGrid) {
                const nearColliders = game.getCollidersNear(vehicleCenter, 40);
                for (let i = 0; i < nearColliders.length; i++) {
                    const c = nearColliders[i];
                    if (c.max.y < 0.5) continue;
                    if (tempRay.intersectBox(c, hitPoint)) {
                        const dist = vehicleCenter.distanceTo(hitPoint);
                        if (dist < closestHitDist) {
                            closestHitDist = dist;
                        }
                    }
                }
            } else if (game && game.baseColliders) {
                for (let i = 0; i < game.baseColliders.length; i++) {
                    const c = game.baseColliders[i];
                    if (c.max.y < 0.5) continue;
                    if (tempRay.intersectBox(c, hitPoint)) {
                        const dist = vehicleCenter.distanceTo(hitPoint);
                        if (dist < closestHitDist) {
                            closestHitDist = dist;
                        }
                    }
                }
            }
            
            const finalDist = Math.max(2.0, closestHitDist - 0.3);
            const finalIdealPos = vehicleCenter.clone().add(rayDir.multiplyScalar(finalDist));
            player.camera.position.lerp(finalIdealPos, 10 * delta);
            
            if (speedRatio > 0.6) {
                const shakeAmt = (speedRatio - 0.6) * 0.15;
                player.camera.position.x += (Math.random() - 0.5) * shakeAmt;
                player.camera.position.y += (Math.random() - 0.5) * shakeAmt;
                player.camera.position.z += (Math.random() - 0.5) * shakeAmt;
            }
            player.camera.lookAt(this.mesh.position.clone().add(new THREE.Vector3(0, 1.0, 0)));
            
            // Position player if driving motorcycle (otherwise hidden)
            if (this.type === 'bike') {
                player.setRidingPose(this, delta);
            } else {
                player.mesh.position.copy(this.mesh.position);
            }
            
            // Visual suspension tilt
            if (this.visualGroup) {
                const leanFactor = this.type === 'bike' ? 0.6 : 0.25;
                const rollDirection = this.type === 'bike' ? -1.0 : 1.0;
                const targetRoll = rollDirection * this.steerAngle * (this.velocity / this.maxSpeed) * leanFactor;
                this.visualGroup.rotation.z = THREE.MathUtils.lerp(this.visualGroup.rotation.z, targetRoll, 10 * delta);
                
                const targetPitch = accelInput * 0.04 * (Math.abs(this.velocity) / this.maxSpeed);
                this.visualGroup.rotation.x = THREE.MathUtils.lerp(this.visualGroup.rotation.x, targetPitch, 8 * delta);
            }
            
            // Tire Smoke Particles
            if (game && (isBraking || (Math.abs(this.steerAngle) > 0.2 && this.velocity > 12))) {
                if (Math.random() > 0.5) {
                    const smokePos = this.mesh.position.clone();
                    const rearOffset = new THREE.Vector3(0, 0.2, 1.5).applyQuaternion(this.mesh.quaternion);
                    const smoke = new Particle(game.scene, smokePos.add(rearOffset), 0xdddddd, 2, 2);
                    game.particlesList.push(smoke);
                }
            }
            
        } else {
            // AI Mode (either Thief or Ambient Traffic)
            const isThief = this.isThief;
            const hasDriver = this.hasDriver;
            
            if (!hasDriver) {
                // Ejected driver or parked car: coast to stop
                this.velocity *= 0.95;
                if (Math.abs(this.velocity) < 0.1) this.velocity = 0;
                this.steerAngle = 0;
                this.wheels.forEach(w => w.rotation.y = 0);
                if (this.visualGroup) {
                    this.visualGroup.rotation.z = THREE.MathUtils.lerp(this.visualGroup.rotation.z, 0, 10 * delta);
                    this.visualGroup.rotation.x = THREE.MathUtils.lerp(this.visualGroup.rotation.x, 0, 8 * delta);
                }
            } else if (isThief) {
                // Thief vehicle: waypoint loop with smooth steering
                if (this.waypoints.length === 0) {
                    this.waypoints = [
                        new THREE.Vector3(40,0,-40), new THREE.Vector3(120,0,-40),
                        new THREE.Vector3(120,0,120), new THREE.Vector3(-120,0,120),
                        new THREE.Vector3(-120,0,-120), new THREE.Vector3(-120,0,-40)
                    ];
                }
                const tt = this.waypoints[this.currentWaypoint];
                const tDir = tt.clone().sub(this.mesh.position); tDir.y = 0;
                if (tDir.length() < 10) {
                    this.currentWaypoint = (this.currentWaypoint + 1) % this.waypoints.length;
                } else {
                    const tf = new THREE.Vector3(0,0,-1).applyQuaternion(this.mesh.quaternion);
                    const tc = new THREE.Vector3().crossVectors(tf, tDir.normalize());
                    this.mesh.rotation.y += tc.y * 4.0 * delta;
                }
                this.velocity = Math.min(22, this.velocity + this.acceleration * delta);
                this.steerAngle = 0;
            } else {
                // ================================================================
                // AMBIENT TRAFFIC - Axis-locked road follower
                // State machine: GO (drive along one axis) | TURNING (rotate in place)
                // Vehicles physically cannot leave their road lane.
                // ================================================================

                if (!this.aiState) this.aiState = 'GO';

                // Seed waypoint if empty
                if (this.waypoints.length === 0) {
                    const adj = this.getAdjacentIntersection(game);
                    this.waypoints = [adj];
                    this.currentWaypoint = 0;
                    if (this.travelDirH === undefined || this.travelDirH === null) {
                        const nd = adj.clone().sub(this.mesh.position);
                        this.travelDirH    = Math.abs(nd.x) > Math.abs(nd.z);
                        this.travelDirSign = this.travelDirH ? Math.sign(nd.x) : Math.sign(nd.z);
                        this.laneCoord     = this.travelDirH ? this.mesh.position.z : this.mesh.position.x;
                    }
                }

                const wpTarget    = this.waypoints[0];
                const distToWP    = this.mesh.position.distanceTo(wpTarget);

                // ---- TURNING: rotate in place until aligned with new road ----
                if (this.aiState === 'TURNING') {
                    let targetRotY;
                    if (this.travelDirH) {
                        targetRotY = this.travelDirSign > 0 ? -Math.PI / 2 : Math.PI / 2;
                    } else {
                        targetRotY = this.travelDirSign > 0 ? Math.PI : 0;
                    }
                    let diff = targetRotY - this.mesh.rotation.y;
                    while (diff >  Math.PI) diff -= Math.PI * 2;
                    while (diff < -Math.PI) diff += Math.PI * 2;

                    this.velocity = 0;
                    this.steerAngle = 0;
                    if (Math.abs(diff) < 0.06) {
                        this.mesh.rotation.y = targetRotY;
                        this.aiState = 'GO';
                    } else {
                        this.mesh.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), 5.5 * delta);
                    }
                }

                // ---- GO: axis-locked driving ----
                if (this.aiState === 'GO') {
                    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.mesh.quaternion);

                    // Forward vehicle detection - simple dot product, no raycasts
                    let aheadDist = Infinity;
                    const allVehs = [...game.vehicles, ...game.ambientVehicles];
                    for (let other of allVehs) {
                        if (other === this || !other.active) continue;
                        const toOther = other.mesh.position.clone().sub(this.mesh.position);
                        toOther.y = 0;
                        const d = toOther.length();
                        if (d < 22) {
                            const dot = fwd.dot(toOther.normalize());
                            if (dot > 0.78) aheadDist = Math.min(aheadDist, d);
                        }
                    }

                    // Speed control
                    const maxSpd = 12;
                    if (aheadDist < 5.5) {
                        this.velocity = Math.max(0, this.velocity - 28 * delta);
                        isBraking = true;
                        if (aheadDist < 4.5 && Math.random() < 0.02) audio.playHornSound();
                    } else if (aheadDist < 13) {
                        this.velocity = Math.max(2, this.velocity - 16 * delta);
                        isBraking = true;
                    } else if (distToWP < 15) {
                        this.velocity = Math.max(4, this.velocity - 6 * delta);
                    } else {
                        this.velocity = Math.min(maxSpd, this.velocity + this.acceleration * delta);
                    }

                    // Intersection arrival
                    if (distToWP < 9 && aheadDist > 5) {
                        // Snap to intersection on the travelling axis
                        if (this.travelDirH) this.mesh.position.x = wpTarget.x;
                        else                 this.mesh.position.z = wpTarget.z;

                        // Pick next road
                        const fromInt = wpTarget.clone();
                        const nextInt = this.getAdjacentIntersection(game);
                        const nd      = nextInt.clone().sub(fromInt);
                        const newH    = Math.abs(nd.x) > Math.abs(nd.z);
                        const newSign = newH ? Math.sign(nd.x) : Math.sign(nd.z);

                        // Lane coord is the perpendicular distance from new road centre
                        const newLane = newH
                            ? fromInt.z + (newSign > 0 ? 5 : -5)
                            : fromInt.x + (newSign > 0 ? -5 : 5);

                        this.travelDirH    = newH;
                        this.travelDirSign = newSign;
                        this.laneCoord     = newLane;
                        this.waypoints     = [nextInt];
                        this.currentWaypoint = 0;
                        this.aiState       = 'TURNING';
                        this.velocity      = 0;
                    }

                    // Axis-locked movement - the key: only move on one axis
                    if (this.velocity > 0) {
                        if (this.travelDirH) {
                            this.mesh.position.x += this.travelDirSign * this.velocity * delta;
                            // Lock Z to lane (lerp so it snaps back if nudged)
                            this.mesh.position.z = THREE.MathUtils.lerp(this.mesh.position.z, this.laneCoord, 14 * delta);
                        } else {
                            this.mesh.position.z += this.travelDirSign * this.velocity * delta;
                            // Lock X to lane
                            this.mesh.position.x = THREE.MathUtils.lerp(this.mesh.position.x, this.laneCoord, 14 * delta);
                        }
                    }

                    this.steerAngle = 0;
                    this.wheels.forEach(w => w.rotation.y = 0);
                }
            }
        }
        
        // Update Tail/Brake light emissive glow
        if (this.tailLightMat) {
            if (isBraking || this.velocity < -1.0) {
                this.tailLightMat.emissiveIntensity = 5.0; // bright brake lights
            } else {
                this.tailLightMat.emissiveIntensity = 0.8; // dim headlights/running lights
            }
        }

        // Update Headlight glow and dynamic spotlight beams
        const isNight = game && game.isNight;
        if (this.headlightMat) {
            this.headlightMat.emissiveIntensity = isNight ? 3.0 : 0.0;
        }
        this.updateHeadlights(isNight, isPlayerDriving);

        // Flashing sirens for police & ambulance
        if (this.active && (this.type === 'police' || this.type === 'ambulance')) {
            const flashActive = this.type === 'police' ? (game.wantedLevel > 0 || this.isThief) : true; 
            if (flashActive && this.sirenLeftMat && this.sirenRightMat) {
                const t = Math.floor(game.currentTime * 10) % 2 === 0;
                this.sirenLeftMat.emissiveIntensity = t ? 8.0 : 0.2;
                this.sirenRightMat.emissiveIntensity = t ? 0.2 : 8.0;
            } else if (this.sirenLeftMat && this.sirenRightMat) {
                this.sirenLeftMat.emissiveIntensity = 0.0;
                this.sirenRightMat.emissiveIntensity = 0.0;
            }
        }

        // Underglow neon plate for sports car
        if (this.active && this.type === 'sports' && this.underglowMat) {
            this.underglowMat.emissiveIntensity = (game && game.isNight) ? (2.0 + Math.sin(game.currentTime * 5) * 0.5) : 0.0;
        }
        
        // Apply movement with collision (PLAYER ONLY - NPC movement is handled in the AI block above)
        if (isPlayerDriving) {
        const nextPos = this.mesh.position.clone();
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.mesh.quaternion);
        nextPos.add(dir.multiplyScalar(this.velocity * delta));
        
        const inOcean = game && game.isPositionInOcean(nextPos);
        let onBridge = false;
        if (inOcean && Math.abs(nextPos.x - 640) < 40 && Math.abs(nextPos.z - 40) < 10) {
            onBridge = true;
        }
        nextPos.y = onBridge ? 0.35 : 0.0;

        let collision = false;
        if (inOcean && !onBridge) collision = true;

        const carBB = new THREE.Box3().setFromCenterAndSize(
            new THREE.Vector3(nextPos.x, 1, nextPos.z),
            new THREE.Vector3(2.2, 2, this.type === 'truck' ? 5.8 : (this.type === 'bike' ? 2.4 : 4.8))
        );

        if (game && game.colliderGrid) {
            const nearColliders = game.getCollidersNear(nextPos, 15);
            for (let c of nearColliders) {
                if (carBB.intersectsBox(c)) { collision = true; break; }
            }
        } else if (game && game.baseColliders) {
            for (let c of game.baseColliders) {
                if (carBB.intersectsBox(c)) { collision = true; break; }
            }
        }

        if (!collision && game.vehicles) {
            const allVehs = [...game.vehicles, ...game.ambientVehicles];
            for (let otherVeh of allVehs) {
                if (otherVeh !== this && otherVeh.active) {
                    const otherBB = new THREE.Box3().setFromCenterAndSize(
                        new THREE.Vector3(otherVeh.mesh.position.x, 1, otherVeh.mesh.position.z),
                        new THREE.Vector3(2.2, 2, otherVeh.type === 'truck' ? 5.8 : (otherVeh.type === 'bike' ? 2.4 : 4.8))
                    );
                    if (carBB.intersectsBox(otherBB)) { collision = true; break; }
                }
            }
        }

        if (!collision) {
            this.mesh.position.copy(nextPos);
            if (game && game.pedestrians) {
                game.pedestrians.forEach(p => {
                    if (p.active) {
                        const dist = this.mesh.position.distanceTo(p.mesh.position);
                        if (dist < 2.8) {
                            const speed = Math.abs(this.velocity);
                            if (speed > 2.0) {
                                p.takeDamage(speed * 1.5, game);
                                const pushDir = p.mesh.position.clone().sub(this.mesh.position).normalize();
                                p.mesh.position.add(pushDir.multiplyScalar(speed * 0.15));
                                if (p.health <= 0) game.addWantedLevel(2);
                                else game.addWantedLevel(1);
                                this.velocity *= 0.85;
                            }
                        }
                    }
                });
            }
        } else {
            const impactSpeed = Math.abs(this.velocity);
            if (impactSpeed > 10.0 && game) {
                const dmg = (impactSpeed - 10.0) * 4.0;
                this.takeDamage(dmg, game);
                if (player) player.takeDamage(dmg * 0.15);
            }
            this.velocity = -this.velocity * 0.2;
            this.mesh.position.sub(dir.multiplyScalar(0.2));
        }
        } // end isPlayerDriving block

        // Hood smoke and fire particles - runs for all vehicles including NPCs
        if (game && this.active) {
            if (this.health > 0 && this.health < this.maxHealth * 0.5) {
                if (Math.random() < 0.15) {
                    const zFront = (this.type === 'truck') ? -1.8 : -1.5;
                    const hoodPos = new THREE.Vector3(0, 0.8, zFront).applyMatrix4(this.mesh.matrixWorld);
                    const smokeColor = (this.health < this.maxHealth * 0.25) ? 0x222222 : 0xbbbbbb;
                    game.particlesList.push(new Particle(game.scene, hoodPos, smokeColor, 1, 1));
                }
            } else if (this.health <= 0) {
                if (Math.random() < 0.3) {
                    const zFront = (this.type === 'truck') ? -1.8 : -1.5;
                    const hoodPos = new THREE.Vector3((Math.random()-0.5)*0.5, 0.8, zFront + (Math.random()-0.5)*0.5).applyMatrix4(this.mesh.matrixWorld);
                    const fireColors = [0xff4400, 0xffaa00, 0xee2200];
                    game.particlesList.push(new Particle(game.scene, hoodPos, fireColors[Math.floor(Math.random()*3)], 2, 2));
                }
            }
        }
    }
    
    takeDamage(amount, game) {
        if (!this.active) return;
        this.health -= amount;
        this.flashWhite();

        // Deform panels based on damage force
        const damageFactor = Math.min(1.0, amount / 50.0);
        if (this.hood && Math.random() < 0.6) {
            this.hood.rotation.x += (Math.random() - 0.5) * 0.15 * damageFactor;
            this.hood.rotation.y += (Math.random() - 0.5) * 0.1 * damageFactor;
            this.hood.position.y += (Math.random() - 0.3) * 0.08 * damageFactor;
        }
        if (this.trunk && Math.random() < 0.5) {
            this.trunk.rotation.x += (Math.random() - 0.5) * 0.15 * damageFactor;
            this.trunk.position.y += (Math.random() - 0.3) * 0.08 * damageFactor;
        }
        if (this.leftMirror && Math.random() < 0.4) {
            this.leftMirror.rotation.z += (Math.random() - 0.5) * 0.3 * damageFactor;
            this.leftMirror.position.y -= Math.random() * 0.15 * damageFactor;
        }
        if (this.rightMirror && Math.random() < 0.4) {
            this.rightMirror.rotation.z += (Math.random() - 0.5) * 0.3 * damageFactor;
            this.rightMirror.position.y -= Math.random() * 0.15 * damageFactor;
        }

        // Crack window materials
        if (this.glassMat && this.health < 60 && Math.random() < 0.5) {
            this.glassMat.color.setHex(0xdddddd);
            this.glassMat.roughness = 0.95;
            this.glassMat.metalness = 0.1;
            this.glassMat.opacity = 0.9;
        }

        // Break headlights
        if (this.health < 40) {
            if (this.headlightMat) {
                this.headlightMat.emissiveIntensity = 0;
                this.headlightMat.color.setHex(0x222222);
            }
            if (this.leftHeadlight) {
                this.mesh.remove(this.leftHeadlight);
                this.leftHeadlight = null;
            }
            if (this.rightHeadlight) {
                this.mesh.remove(this.rightHeadlight);
                this.rightHeadlight = null;
            }
        }

        if (this.health <= 0) {
            this.explode(game);
        }
    }
    
    flashWhite() {
        const oldEmissives = [];
        this.mesh.traverse(child => {
            if (child.isMesh && child.material) {
                if (child.material.emissive) {
                    oldEmissives.push({
                        mesh: child,
                        color: child.material.emissive.getHex(),
                        intensity: child.material.emissiveIntensity || 0
                    });
                    child.material.emissive.setHex(0xffffff);
                    child.material.emissiveIntensity = 2.0;
                }
            }
        });
        
        setTimeout(() => {
            if (this.active) {
                oldEmissives.forEach(item => {
                    item.mesh.material.emissive.setHex(item.color);
                    item.mesh.material.emissiveIntensity = item.intensity;
                });
            }
        }, 100);
    }
    
    explode(game) {
        this.active = false;
        this.removeDriver();
        
        this.updateHeadlights(false, false);
        
        this.mesh.traverse(child => {
            if (child.isMesh && child.material) {
                if (child.material.color) child.material.color.setHex(0x111111); // charred charcoal black
                if (child.material.emissive) {
                    child.material.emissive.setHex(0xff3300);
                    child.material.emissiveIntensity = 1.5;
                }
            }
        });
        this.velocity = 0;
        audio.playImpactSound();

        // If player was driving, eject them and deal explosion damage
        if (game && game.drivingState && game.playerVehicle === this) {
            game.drivingState = false;
            game.playerVehicle = null;
            const exitPos = new THREE.Vector3(-2.0, 1.0, 0).applyMatrix4(this.mesh.matrixWorld);
            game.player.mesh.position.copy(exitPos);
            game.player.mesh.rotation.set(0, game.player.yaw, 0);
            game.player.mesh.visible = true;
            game.player.resetPose();
            game.player.takeDamage(45);
        }
    }

    updateHeadlights(isNight, isPlayerDriving) {
        const shouldHaveHeadlights = isNight && this.active && isPlayerDriving;

        if (shouldHaveHeadlights) {
            if (!this.leftHeadlight && !this.rightHeadlight && this.type !== 'bike') {
                const zFront = (this.type === 'truck') ? -2.4 : 
                                (this.type === 'sports') ? -2.2 : -2.4;
                const yHeight = 0.65;
                const xOffset = 0.7;

                this.spotTarget = new THREE.Object3D();
                this.spotTarget.position.set(0, yHeight - 0.2, zFront - 15);
                this.mesh.add(this.spotTarget);

                this.leftHeadlight = new THREE.SpotLight(0xfffae6, 15.0, 50, Math.PI / 6, 0.4, 1);
                this.leftHeadlight.position.set(-xOffset, yHeight, zFront);
                this.leftHeadlight.target = this.spotTarget;
                this.leftHeadlight.castShadow = true;
                this.leftHeadlight.shadow.bias = -0.0005;
                this.leftHeadlight.shadow.mapSize.width = 512;
                this.leftHeadlight.shadow.mapSize.height = 512;
                
                this.rightHeadlight = new THREE.SpotLight(0xfffae6, 15.0, 50, Math.PI / 6, 0.4, 1);
                this.rightHeadlight.position.set(xOffset, yHeight, zFront);
                this.rightHeadlight.target = this.spotTarget;
                this.rightHeadlight.castShadow = true;
                this.rightHeadlight.shadow.bias = -0.0005;
                this.rightHeadlight.shadow.mapSize.width = 512;
                this.rightHeadlight.shadow.mapSize.height = 512;

                this.mesh.add(this.leftHeadlight);
                this.mesh.add(this.rightHeadlight);
            } else if (!this.headlight && this.type === 'bike') {
                const zFront = -1.05;
                const yHeight = 1.0;
                
                this.spotTarget = new THREE.Object3D();
                this.spotTarget.position.set(0, yHeight - 0.2, zFront - 15);
                this.mesh.add(this.spotTarget);

                this.headlight = new THREE.SpotLight(0xffffff, 15.0, 45, Math.PI / 5, 0.5, 1);
                this.headlight.position.set(0, yHeight, zFront);
                this.headlight.target = this.spotTarget;
                this.headlight.castShadow = true;
                this.headlight.shadow.bias = -0.0005;
                this.headlight.shadow.mapSize.width = 512;
                this.headlight.shadow.mapSize.height = 512;

                this.mesh.add(this.headlight);
            }
        } else {
            if (this.leftHeadlight) {
                this.mesh.remove(this.leftHeadlight);
                if (this.leftHeadlight.shadow && this.leftHeadlight.shadow.map) {
                    this.leftHeadlight.shadow.map.dispose();
                }
                this.leftHeadlight = null;
            }
            if (this.rightHeadlight) {
                this.mesh.remove(this.rightHeadlight);
                if (this.rightHeadlight.shadow && this.rightHeadlight.shadow.map) {
                    this.rightHeadlight.shadow.map.dispose();
                }
                this.rightHeadlight = null;
            }
            if (this.headlight) {
                this.mesh.remove(this.headlight);
                if (this.headlight.shadow && this.headlight.shadow.map) {
                    this.headlight.shadow.map.dispose();
                }
                this.headlight = null;
            }
            if (this.spotTarget) {
                this.mesh.remove(this.spotTarget);
                this.spotTarget = null;
            }
        }
    }
}

export class Pedestrian {
    constructor(scene, position) {
        this.scene = scene;
        this.active = true;
        this.isPanicked = false;
        this.panicTimer = 0;
        
        this.mesh = new THREE.Group();
        this.mesh.userData.dynamic = true;
        
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xffccaa, roughness: 0.6 });
        const shirtColors = [0xff3355, 0x33ff55, 0x3355ff, 0xffcc00, 0xff33ff, 0x33ffff, 0xdddddd, 0x444444];
        const shirtColor = shirtColors[Math.floor(Math.random() * shirtColors.length)];
        const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.8 });
        
        const pantsColors = [0x111111, 0x222222, 0x1c2e4a, 0x5c4033];
        const pantsColor = pantsColors[Math.floor(Math.random() * pantsColors.length)];
        const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.9 });
        
        const shoeMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 });
        const hatMat = new THREE.MeshStandardMaterial({ color: [0x111111, 0xffffff, 0x0055ff, 0xcc0000][Math.floor(Math.random()*4)], roughness: 0.6 });
        const hairMat = new THREE.MeshStandardMaterial({ color: [0x221100, 0x111111, 0xcc8833, 0x777777][Math.floor(Math.random()*4)], roughness: 0.8 });
        const glassesMat = new THREE.MeshStandardMaterial({ color: 0x010101, metalness: 0.9, roughness: 0.1 });

        // Head (rounded sphere)
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 16), skinMat);
        head.position.y = 1.65;
        head.castShadow = true;
        this.mesh.add(head);

        // Neck
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.15, 8), skinMat);
        neck.position.y = 1.45;
        neck.castShadow = true;
        this.mesh.add(neck);

        // Random head accessory: 35% cap, 45% hair, 20% bald
        const accRand = Math.random();
        if (accRand < 0.35) {
            // Cap
            const capBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.12, 12), hatMat);
            capBase.position.set(0, 1.8, 0);
            this.mesh.add(capBase);
            const capVisor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.2), hatMat);
            capVisor.position.set(0, 1.78, -0.22);
            this.mesh.add(capVisor);
        } else if (accRand < 0.8) {
            // Hair block
            const hair = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.18, 0.48), hairMat);
            hair.position.set(0, 1.8, 0.02);
            this.mesh.add(hair);
        }
        
        // Random Sunglasses: 40% chance
        if (Math.random() < 0.4) {
            const shades = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.04), glassesMat);
            shades.position.set(0, 1.68, -0.22);
            this.mesh.add(shades);
        }

        // Torso (tapered shirt cylinder with glowing panel)
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.8, 12), shirtMat);
        torso.position.y = 1.05;
        torso.castShadow = true;
        torso.userData.isTorso = true;
        this.mesh.add(torso);
        
        // Tech implants / pocket details on clothes
        const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.04), new THREE.MeshBasicMaterial({ color: 0x00fffc }));
        pocket.position.set(0.12, 1.15, -0.22);
        this.mesh.add(pocket);

        // Arms (detailed cylinders with skin-colored hands)
        const armGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.6, 8);
        
        this.leftArm = new THREE.Group();
        const lArmMesh = new THREE.Mesh(armGeo, shirtMat);
        lArmMesh.position.y = -0.3;
        lArmMesh.castShadow = true;
        this.leftArm.add(lArmMesh);
        const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), skinMat);
        lHand.position.y = -0.62;
        this.leftArm.add(lHand);
        this.leftArm.position.set(-0.42, 1.35, 0);
        this.mesh.add(this.leftArm);

        this.rightArm = new THREE.Group();
        const rArmMesh = new THREE.Mesh(armGeo, shirtMat);
        rArmMesh.position.y = -0.3;
        rArmMesh.castShadow = true;
        this.rightArm.add(rArmMesh);
        const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), skinMat);
        rHand.position.y = -0.62;
        this.rightArm.add(rHand);
        this.rightArm.position.set(0.42, 1.35, 0);
        this.mesh.add(this.rightArm);

        // Legs (pants cylinders with shoes)
        const legGeo = new THREE.CylinderGeometry(0.12, 0.1, 0.65, 8);
        
        this.leftLeg = new THREE.Group();
        const lLegMesh = new THREE.Mesh(legGeo, pantsMat);
        lLegMesh.position.y = -0.325;
        lLegMesh.castShadow = true;
        this.leftLeg.add(lLegMesh);
        const lShoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.26), shoeMat);
        lShoe.position.set(0, -0.65, -0.06);
        this.leftLeg.add(lShoe);
        this.leftLeg.position.set(-0.16, 0.7, 0);
        this.mesh.add(this.leftLeg);

        this.rightLeg = new THREE.Group();
        const rLegMesh = new THREE.Mesh(legGeo, pantsMat);
        rLegMesh.position.y = -0.325;
        rLegMesh.castShadow = true;
        this.rightLeg.add(rLegMesh);
        const rShoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.26), shoeMat);
        rShoe.position.set(0, -0.65, -0.06);
        this.rightLeg.add(rShoe);
        this.rightLeg.position.set(0.16, 0.7, 0);
        this.mesh.add(this.rightLeg);
        
        this.mesh.position.copy(position);
        this.scene.add(this.mesh);
        
        this.speed = 1.5 + Math.random();
        this.walkCycle = 0;
        
        const dirs = [
            new THREE.Vector3(1, 0, 0),
            new THREE.Vector3(-1, 0, 0),
            new THREE.Vector3(0, 0, 1),
            new THREE.Vector3(0, 0, -1)
        ];
        this.targetDirection = dirs[Math.floor(Math.random() * dirs.length)];
        this.changeDirTimer = Math.random() * 5 + 3;
        this.bubble = null;
        this.health = 25;
        this.maxHealth = 25;
    }

    createSpeechBubble(text) {
        audio.playSpeechSound();
        if (this.bubble) {
            this.mesh.remove(this.bubble);
        }
        
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');
        
        // Draw speech bubble background
        ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
        ctx.strokeStyle = '#00fffc';
        ctx.lineWidth = 4;
        
        ctx.beginPath();
        if (ctx.roundRect) {
            ctx.roundRect(10, 10, 236, 44, 15);
        } else {
            ctx.rect(10, 10, 236, 44);
        }
        ctx.fill();
        ctx.stroke();
        
        // Text
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 20px Outfit, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(text, 128, 38);
        
        const texture = new THREE.CanvasTexture(canvas);
        const mat = new THREE.SpriteMaterial({ map: texture, transparent: true });
        this.bubble = new THREE.Sprite(mat);
        this.bubble.scale.set(4, 1, 1);
        this.bubble.position.y = 2.4; // above head
        
        this.mesh.add(this.bubble);
        
        // Auto remove speech bubble
        setTimeout(() => {
            if (this.bubble && this.mesh) {
                this.mesh.remove(this.bubble);
                this.bubble = null;
            }
        }, 2000);
    }

    panic(dangerPos) {
        if (this.isPanicked) return;
        this.isPanicked = true;
        this.panicTimer = 5.0; // run for 5 seconds
        
        // Run direction directly away from danger position
        const runDir = this.mesh.position.clone().sub(dangerPos);
        runDir.y = 0;
        if (runDir.length() > 0) {
            runDir.normalize();
            this.targetDirection.copy(runDir);
        }
        
        this.speed = 6.0; // sprint!
        
        const screams = ["AAAH!", "HELP!", "WATCH OUT!", "RUN!", "NOOO!"];
        const randScream = screams[Math.floor(Math.random() * screams.length)];
        this.createSpeechBubble(randScream);
    }
    
    canCrossRoad(game) {
        const localX = Math.abs((this.mesh.position.x + 40) % 80 - 40);
        const localZ = Math.abs((this.mesh.position.z + 40) % 80 - 40);
        return (localX > 27 || localZ > 27);
    }
    
    startCrossing(game) {
        const totalSize = 80;
        const blockX = Math.round((this.mesh.position.x - 40) / totalSize) * totalSize + 40;
        const blockZ = Math.round((this.mesh.position.z - 40) / totalSize) * totalSize + 40;
        const toCenter = new THREE.Vector3(blockX, 0, blockZ).sub(this.mesh.position);
        toCenter.y = 0;
        if (toCenter.length() > 0) {
            toCenter.normalize();
            this.targetDirection.copy(toCenter).multiplyScalar(-1); // walk across road
        }
    }

    setLOD(isFar) {
        if (this.leftArm) this.leftArm.visible = !isFar;
        if (this.rightArm) this.rightArm.visible = !isFar;
        this.mesh.children.forEach(child => {
            if (child === this.leftLeg || child === this.rightLeg || (child.userData && child.userData.isTorso)) {
                child.visible = true;
            } else {
                child.visible = !isFar;
            }
        });
    }

    update(delta, game) {
        if (!this.active) return;
        
        if (this.state === undefined) {
            this.state = 'walk';
            this.stateTimer = Math.random() * 6 + 4;
        }

        // Panic timer count down
        if (this.isPanicked) {
            this.panicTimer -= delta;
            if (this.panicTimer <= 0) {
                this.isPanicked = false;
                this.state = 'walk';
                this.speed = 1.5 + Math.random(); // restore normal walking speed
            }
        }
        
        // Reaction to speeding cars
        if (game) {
            const allVehs = [...game.vehicles, ...game.ambientVehicles];
            for (let v of allVehs) {
                if (v.active && Math.abs(v.velocity) > 10) {
                    const dist = this.mesh.position.distanceTo(v.mesh.position);
                    if (dist < 12) {
                        this.panic(v.mesh.position);
                    }
                }
            }
        }
        
        // Behavior states state machine
        if (!this.isPanicked) {
            this.stateTimer -= delta;
            if (this.stateTimer <= 0) {
                const r = Math.random();
                if (r < 0.18) {
                    this.state = 'idle';
                    this.stateTimer = Math.random() * 3 + 2;
                    this.speed = 0;
                } else if (r < 0.33 && this.canCrossRoad(game)) {
                    this.state = 'cross';
                    this.stateTimer = 7.0; // 7 seconds to cross
                    this.speed = 2.2;
                    this.startCrossing(game);
                } else if (r < 0.48) {
                    // Talk state: stop and show street slang speech bubble
                    this.state = 'talk';
                    this.stateTimer = Math.random() * 3 + 2.5;
                    this.speed = 0;
                    const slang = [
                        'Yo!', 'Nice ride!', 'Crazy weather.',
                        'What\'s good?', 'Catch you later!',
                        'You see that?!', 'Stay fresh!',
                        'Bruh...', 'Let\'s roll.', 'Big moves!',
                        'Sunshine city!', 'No way!', 'For real?',
                        'That\'s wild.', 'Keep it real!'
                    ];
                    const msg = slang[Math.floor(Math.random() * slang.length)];
                    this.createSpeechBubble(msg);
                    // Face a random direction while talking
                    const dirs = [
                        new THREE.Vector3(1, 0, 0),
                        new THREE.Vector3(-1, 0, 0),
                        new THREE.Vector3(0, 0, 1),
                        new THREE.Vector3(0, 0, -1)
                    ];
                    this.targetDirection = dirs[Math.floor(Math.random() * dirs.length)];
                } else {
                    this.state = 'walk';
                    this.stateTimer = Math.random() * 10 + 5;
                    this.speed = 1.5 + Math.random();
                    
                    const dirs = [
                        new THREE.Vector3(1, 0, 0),
                        new THREE.Vector3(-1, 0, 0),
                        new THREE.Vector3(0, 0, 1),
                        new THREE.Vector3(0, 0, -1)
                    ];
                    this.targetDirection = dirs[Math.floor(Math.random() * dirs.length)];
                }
            }
        }
        
        const nextPos = this.mesh.position.clone().add(this.targetDirection.clone().multiplyScalar(this.speed * delta));
        
        let collision = false;
        const inOcean = game && game.isPositionInOcean(nextPos);
        let onBridge = false;
        if (inOcean && Math.abs(nextPos.x - 640) < 40 && Math.abs(nextPos.z - 40) < 10) {
            onBridge = true;
        }
        if (inOcean && !onBridge) {
            collision = true;
        }
        const pedBB = new THREE.Box3().setFromCenterAndSize(nextPos, new THREE.Vector3(0.8, 2, 0.8));
        
        // Use Grid Spatial Partitioning if available on game
        const collidersToCheck = (game && game.getCollidersNear) 
            ? game.getCollidersNear(nextPos, 15) 
            : (game ? game.baseColliders : []);
            
        for (let c of collidersToCheck) {
            if (pedBB.intersectsBox(c)) {
                collision = true;
                break;
            }
        }
        
        if (!collision) {
            this.mesh.position.copy(nextPos);
        } else {
            this.targetDirection.multiplyScalar(-1);
            this.stateTimer = Math.random() * 4 + 2;
            this.state = 'walk';
            this.speed = 1.5 + Math.random();
        }
        
        const targetRot = Math.atan2(this.targetDirection.x, this.targetDirection.z);
        this.mesh.rotation.y = targetRot;
        
        if (this.speed > 0.1) {
            this.walkCycle += this.speed * delta * 2.5;
            this.leftLeg.rotation.x = Math.sin(this.walkCycle) * 0.4;
            this.rightLeg.rotation.x = Math.sin(this.walkCycle + Math.PI) * 0.4;
            this.leftArm.rotation.x = Math.sin(this.walkCycle + Math.PI) * 0.2;
            this.rightArm.rotation.x = Math.sin(this.walkCycle) * 0.2;
        } else {
            // Breathe idle
            this.walkCycle += delta * 1.5;
            this.leftLeg.rotation.x = 0;
            this.rightLeg.rotation.x = 0;
            this.leftArm.rotation.z = 0.05 + Math.sin(this.walkCycle) * 0.03;
            this.rightArm.rotation.z = -0.05 - Math.sin(this.walkCycle) * 0.03;
        }
    }

    takeDamage(amount, game) {
        if (!this.active) return;
        this.health -= amount;
        this.panic(this.mesh.position);
        
        const oldEmissives = [];
        this.mesh.traverse(child => {
            if (child.isMesh && child.material) {
                if (child.material.emissive) {
                    oldEmissives.push({
                        mesh: child,
                        color: child.material.emissive.getHex(),
                        intensity: child.material.emissiveIntensity || 0
                    });
                    child.material.emissive.setHex(0xff0000);
                    child.material.emissiveIntensity = 2.0;
                }
            }
        });
        
        setTimeout(() => {
            if (this.active) {
                oldEmissives.forEach(item => {
                    item.mesh.material.emissive.setHex(item.color);
                    item.mesh.material.emissiveIntensity = item.intensity;
                });
            }
        }, 100);

        if (this.health <= 0) {
            this.die(game);
        }
    }

    die(game) {
        this.active = false;
        this.scene.remove(this.mesh);
        audio.playImpactSound();
        
        if (game) {
            const p = new Particle(this.scene, this.mesh.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 0x990000, 15, 4);
            game.particlesList.push(p);
            
            const dropAmt = Math.floor(Math.random() * 30) + 10;
            if (typeof game.spawnMoneyPickup === 'function') {
                game.spawnMoneyPickup(this.mesh.position, dropAmt);
            }
        }
    }
}

export class Drone {
    constructor(scene, position, type = 'normal') {
        this.scene = scene;
        this.active = true;
        this.type = type;
        
        this.mesh = new THREE.Group();
        this.mesh.userData.dynamic = true;
        
        // PBR Materials for Cyber Drone
        const metalMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.9, roughness: 0.15 });
        const orangeMat = new THREE.MeshStandardMaterial({ color: 0xff5500, metalness: 0.8, roughness: 0.2 });
        const neonGreenMat = new THREE.MeshBasicMaterial({ color: 0x39ff14 }); // glowing laser eye
        const goldTrim = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.95, roughness: 0.1 });
        const tireMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
        const rimMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 1.0, roughness: 0.2 });
        
        // Drone Center Body (Octahedron or spherical capsule)
        const bodyGeo = new THREE.SphereGeometry(0.35, 12, 12);
        bodyGeo.scale(1, 0.7, 1);
        const body = new THREE.Mesh(bodyGeo, metalMat);
        body.castShadow = true;
        this.mesh.add(body);
        
        // Scanner Eye (glow green)
        const eyeGeo = new THREE.BoxGeometry(0.2, 0.08, 0.08);
        const eye = new THREE.Mesh(eyeGeo, neonGreenMat);
        eye.position.set(0, 0.05, -0.32);
        this.mesh.add(eye);
        
        // 4 Quadcopter Arms
        const armGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.7, 8);
        armGeo.rotateX(Math.PI / 2);
        
        this.rotors = [];
        const rotorGeo = new THREE.BoxGeometry(0.6, 0.01, 0.05);
        
        const armPositions = [
            { x: 0.4, z: 0.4, rot: Math.PI / 4 },
            { x: -0.4, z: 0.4, rot: -Math.PI / 4 },
            { x: 0.4, z: -0.4, rot: -Math.PI / 4 },
            { x: -0.4, z: -0.4, rot: Math.PI / 4 }
        ];
        
        armPositions.forEach(p => {
            const arm = new THREE.Mesh(armGeo, metalMat);
            arm.position.set(p.x * 0.7, 0, p.z * 0.7);
            arm.lookAt(new THREE.Vector3(0, 0, 0));
            this.mesh.add(arm);
            
            // Rotor motor
            const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 8), goldTrim);
            motor.position.set(p.x, 0.08, p.z);
            this.mesh.add(motor);
            
            // Rotor blade
            const rotor = new THREE.Mesh(rotorGeo, metalMat);
            rotor.position.set(p.x, 0.13, p.z);
            this.mesh.add(rotor);
            this.rotors.push(rotor);
        });
        
        // Floating ring guard
        const guard = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.03, 8, 24), orangeMat);
        guard.rotation.x = Math.PI / 2;
        this.mesh.add(guard);
        
        // Searchlight under drone (PointLight to avoid WebGL Max Fragment Uniform Limits)
        this.spotlight = new THREE.PointLight(0x39ff14, 10.0, 20, 1.2);
        this.spotlight.position.set(0, -0.1, 0);
        this.mesh.add(this.spotlight);
        
        this.mesh.position.copy(position);
        this.scene.add(this.mesh);
        
        this.health = 40;
        this.maxHealth = 40;
        this.speed = 8.0;
        this.lastAttackTime = 0;
        this.hoverTime = Math.random() * 100;
        
        this.mesh.userData = { entity: this };
    }
    
    update(delta, player, game) {
        if (!this.active || player.health <= 0) return;
        
        // Rotor spinning
        this.rotors.forEach((r, idx) => {
            r.rotation.y += delta * (idx % 2 === 0 ? 25 : -25);
        });
        
        this.hoverTime += delta;
        
        // Face the player
        this.mesh.lookAt(player.mesh.position);
        
        const dist = this.mesh.position.distanceTo(player.mesh.position);
        
        // Oscillate height (hover physics)
        const targetY = player.mesh.position.y + 6.0 + Math.sin(this.hoverTime * 3) * 0.7;
        const currentY = this.mesh.position.y;
        this.mesh.position.y = THREE.MathUtils.lerp(currentY, targetY, 2.5 * delta);
        
        // Move towards/around player
        if (dist > 12) {
            // Hover closer
            const dir = player.mesh.position.clone().sub(this.mesh.position);
            dir.y = 0; // vertical handled by hover oscillation
            dir.normalize();
            this.mesh.position.add(dir.multiplyScalar(this.speed * delta));
        } else if (dist < 8) {
            // Back away slightly
            const dir = this.mesh.position.clone().sub(player.mesh.position);
            dir.y = 0;
            dir.normalize();
            this.mesh.position.add(dir.multiplyScalar(this.speed * 0.5 * delta));
        } else {
            // Circle player
            const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.mesh.quaternion);
            this.mesh.position.add(right.multiplyScalar(this.speed * 0.3 * delta));
        }
        
        // Firing green laser when player is close
        if (dist <= 30) {
            const attackCooldown = 1.4;
            if (game.currentTime - this.lastAttackTime > attackCooldown) {
                this.lastAttackTime = game.currentTime;
                this.shootPlayer(player, game);
            }
        }
    }
    
    shootPlayer(player, game) {
        audio.playShootSound();
        
        const origin = this.mesh.position.clone().add(new THREE.Vector3(0, -0.2, 0));
        const playerHeart = player.mesh.position.clone().add(new THREE.Vector3(0, 1.2, 0));
        
        // Draw green laser line
        const tracerGeo = new THREE.BufferGeometry().setFromPoints([origin, playerHeart]);
        const tracerMat = new THREE.LineBasicMaterial({ color: 0x39ff14, transparent: true, opacity: 0.9 });
        const tracer = new THREE.Line(tracerGeo, tracerMat);
        this.scene.add(tracer);
        setTimeout(() => this.scene.remove(tracer), 60);
        
        // Muzzle flare particle
        const flashGeo = new THREE.SphereGeometry(0.15, 8, 8);
        const flashMat = new THREE.MeshBasicMaterial({ color: 0x39ff14 });
        const flash = new THREE.Mesh(flashGeo, flashMat);
        flash.position.copy(origin);
        this.scene.add(flash);
        setTimeout(() => this.scene.remove(flash), 40);
        
        // Apply damage to player
        player.takeDamage(6);
    }
    
    takeDamage(amount) {
        if (!this.active) return;
        this.health -= amount;
        this.flashWhite();
        if (this.health <= 0) {
            this.die();
        }
    }
    
    flashWhite() {
        const oldEmissives = [];
        this.mesh.traverse(child => {
            if (child.isMesh && child.material) {
                if (child.material.emissive) {
                    oldEmissives.push({
                        mesh: child,
                        color: child.material.emissive.getHex(),
                        intensity: child.material.emissiveIntensity || 0
                    });
                    child.material.emissive.setHex(0xffffff);
                    child.material.emissiveIntensity = 2.0;
                }
            }
        });
        
        setTimeout(() => {
            if (this.active) {
                oldEmissives.forEach(item => {
                    item.mesh.material.emissive.setHex(item.color);
                    item.mesh.material.emissiveIntensity = item.intensity;
                });
            }
        }, 100);
    }
    
    die() {
        this.active = false;
        audio.playImpactSound();
        this.scene.remove(this.mesh);
    }
}