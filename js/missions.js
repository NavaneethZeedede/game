import * as THREE from 'three';
import { Enemy, Vehicle, Pedestrian } from './entities.js';
import { ui } from './ui.js';

export const MISSION_DATA = [
    {
        id: 1,
        title: "Ken's Intimidation",
        objective: "Destroy the rival's parked sports car near the office.",
        dialogue: "Hey kid, welcome to the family. Some punk thinks he owns these streets. Take a gun, find his sports car parked down the road, and destroy it to teach him a lesson.",
        reward: 200,
        setup: (game) => {
            // Player starts next to Ken
            game.player.mesh.position.set(70, 1, -180);
            
            // Spawn target parked sports car nearby
            game.targetVehicle = new Vehicle(game.scene, new THREE.Vector3(120, 0, -120), false, 'sports');
            game.vehicles.push(game.targetVehicle);
            
            game.setObjectiveMarker(game.targetVehicle.mesh.position);
            ui.updateMission("Ken's Intimidation", "Find and destroy the rival's sports car.");
        },
        check: (game) => {
            if (game.targetVehicle && !game.targetVehicle.active) {
                return true;
            }
            return false;
        }
    },
    {
        id: 2,
        title: "Taxi Smash",
        objective: "Jack a taxi and smash Ken's rival's taxi parked at the Mall.",
        dialogue: "Good job on the car. Now, the rival taxi company is cutting into my profits. Get yourself a taxi cab, head over to the Plaza Mall, and wreck their main cab parked there.",
        reward: 400,
        setup: (game) => {
            game.player.mesh.position.set(70, 1, -180);
            
            // Spawn a taxi next to player to jack
            const taxi = new Vehicle(game.scene, new THREE.Vector3(80, 0, -140), false, 'taxi');
            game.vehicles.push(taxi);
            
            // Spawn target rival taxi at the Plaza Mall
            game.targetVehicle = new Vehicle(game.scene, new THREE.Vector3(80, 0, 120), false, 'taxi');
            game.vehicles.push(game.targetVehicle);
            
            game.setObjectiveMarker(game.targetVehicle.mesh.position);
            ui.updateMission("Taxi Smash", "Jack a taxi and destroy the rival taxi at the Mall.");
        },
        check: (game) => {
            if (game.targetVehicle && !game.targetVehicle.active) {
                return true;
            }
            return false;
        }
    },
    {
        id: 3,
        title: "The Cargo Run",
        objective: "Deliver cargo from the Southern Harbor docks to the Diner.",
        dialogue: "A major shipment has arrived at the Southern Harbor docks. Head down there, collect the cargo package from the docks, and deliver it to the Diner restaurant in the City. There is no timer on this cargo, so drive safely. Both the pickup docks and the Diner delivery zone are marked in the sky with glowing vertical beams of light!",
        reward: 300,
        setup: (game) => {
            game.player.mesh.position.set(70, 1, -180);
            game.stage = 'pickup';
            
            // Spawn a fast sports car for the run
            const runCar = new Vehicle(game.scene, new THREE.Vector3(80, 0, -140), false, 'sports');
            game.vehicles.push(runCar);
            
            // Cargo pickup marker (Harbor: x = 0, z = 620) - Upgraded to Pixar-style holographic marker
            game.cargoMarker = new THREE.Group();
            
            // Outer rotating neon rings
            const ringGeo = new THREE.TorusGeometry(1.5, 0.08, 8, 32);
            const ringMat = new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0.6 });
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.rotation.x = Math.PI / 2;
            game.cargoMarker.add(ring);
            
            // Core crystal shape
            const crystalGeo = new THREE.OctahedronGeometry(1.0, 0);
            const crystalMat = new THREE.MeshStandardMaterial({
                color: 0xffaa00,
                emissive: 0xffaa00,
                emissiveIntensity: 1.5,
                metalness: 0.9,
                roughness: 0.1,
                transparent: true,
                opacity: 0.85
            });
            const crystal = new THREE.Mesh(crystalGeo, crystalMat);
            crystal.position.y = 0.5;
            game.cargoMarker.add(crystal);
            
            // Floating arrow pointing down
            const arrowGeo = new THREE.ConeGeometry(0.5, 1.0, 4);
            arrowGeo.rotateX(Math.PI); // point down
            const arrowMat = new THREE.MeshStandardMaterial({
                color: 0xffcc00,
                emissive: 0xffcc00,
                emissiveIntensity: 2.0
            });
            const arrow = new THREE.Mesh(arrowGeo, arrowMat);
            arrow.position.y = 2.4;
            game.cargoMarker.add(arrow);
            
            // Store reference to parts for animate function to access
            crystal.userData = {
                animate: (time) => {
                    crystal.rotation.y = time * 2.0;
                    crystal.position.y = 0.5 + Math.sin(time * 3.0) * 0.2;
                    arrow.position.y = 2.4 + Math.sin(time * 3.0) * 0.15;
                    arrow.rotation.y = time * -1.5;
                    ring.scale.set(1 + Math.sin(time * 2) * 0.1, 1 + Math.sin(time * 2) * 0.1, 1);
                }
            };
            
            game.cargoMarker.position.set(0, 1.0, 620);
            game.scene.add(game.cargoMarker);
            game.missionObjectsGroup.add(game.cargoMarker);
            
            // Show both pickup (Harbor) and delivery (Diner) points from the start
            game.setObjectiveMarkers([game.cargoMarker.position, game.restaurantPos]);
            ui.updateMission("The Cargo Run", "1. Pick up cargo at the Southern Harbor. 2. Deliver cargo to the Diner.");
        },
        check: (game, delta) => {
            const playerPos = game.drivingState && game.playerVehicle ? game.playerVehicle.mesh.position : game.player.mesh.position;
            
            if (game.stage === 'pickup') {
                if (playerPos.distanceTo(game.cargoMarker.position) < 12.0) {
                    if (game.cargoMarker.parent) {
                        game.cargoMarker.parent.remove(game.cargoMarker);
                    }
                    game.scene.remove(game.cargoMarker);
                    game.cargoMarker = null;
                    game.stage = 'deliver';
                    // After pickup, only the Diner remains as objective
                    game.setObjectiveMarker(game.restaurantPos);
                    ui.updateMission("The Cargo Run", "Deliver the cargo package to the Diner restaurant!");
                    audio.playImpactSound();
                }
            } else if (game.stage === 'deliver') {
                if (playerPos.distanceTo(game.restaurantPos) < 18.0) {
                    return true;
                }
            }
            
            // Display instructions in interaction prompt
            const prompt = document.getElementById('interaction-prompt');
            if (prompt) {
                if (game.stage === 'pickup') {
                    prompt.innerHTML = `<p style="color:#00ffcc; font-weight:bold;">CARGO RUN: Collect package at the Southern Harbor</p>`;
                } else {
                    prompt.innerHTML = `<p style="color:#ff0055; font-weight:bold;">CARGO RUN: Deliver cargo to the Diner</p>`;
                }
                prompt.classList.remove('hidden');
            }
            return false;
        }
    },
    {
        id: 4,
        title: "Ambulance Heist",
        objective: "Steal an ambulance from the Hospital and deliver it to the Garage.",
        dialogue: "We need medical supplies for the crew, kid. Go to the Hospital, steal one of their ambulances, lose the cops that'll chase you, and park it in our Garage.",
        reward: 500,
        setup: (game) => {
            game.player.mesh.position.set(70, 1, -180);
            game.stage = 'steal';
            
            // Spawn ambulance at Hospital (x = 0, z = 120)
            game.targetVehicle = new Vehicle(game.scene, new THREE.Vector3(0, 0, 120), false, 'ambulance');
            game.vehicles.push(game.targetVehicle);
            
            game.setObjectiveMarker(game.targetVehicle.mesh.position);
            ui.updateMission("Ambulance Heist", "Go to the Hospital and hijack the Ambulance.");
        },
        check: (game) => {
            if (game.stage === 'steal') {
                if (game.drivingState && game.playerVehicle === game.targetVehicle) {
                    game.stage = 'deliver';
                    game.addWantedLevel(2); // Instantly get wanted stars!
                    game.setObjectiveMarker(game.garagePos);
                    ui.updateMission("Ambulance Heist", "Deliver ambulance to the Garage and lose the police!");
                }
            } else if (game.stage === 'deliver') {
                const playerPos = game.playerVehicle.mesh.position;
                if (playerPos.distanceTo(game.garagePos) < 15.0) {
                    game.wantedLevel = 0;
                    game.updateHUD();
                    return true;
                }
            }
            return false;
        }
    },
    {
        id: 5,
        title: "Silencing the Snitch",
        objective: "Pursue and eliminate the snitch driving a sports car.",
        dialogue: "One of our guys went soft, kid. He's driving a fast sports car around the City center, looking to talk to the feds. Find him and shut him down for good.",
        reward: 600,
        setup: (game) => {
            game.player.mesh.position.set(70, 1, -180);
            
            // Fast sports car for player
            const playerCar = new Vehicle(game.scene, new THREE.Vector3(80, 0, -140), false, 'sports');
            game.vehicles.push(playerCar);
            
            // Snitch vehicle
            game.targetVehicle = new Vehicle(game.scene, new THREE.Vector3(0, 0, 0), true, 'sports');
            game.targetVehicle.spawnDriver();
            game.vehicles.push(game.targetVehicle);
            
            game.setObjectiveMarker(game.targetVehicle.mesh.position);
            ui.updateMission("Silencing the Snitch", "Chase down and destroy the snitch's sports car.");
        },
        check: (game) => {
            if (game.targetVehicle && !game.targetVehicle.active) {
                return true;
            }
            if (game.targetVehicle) {
                game.setObjectiveMarker(game.targetVehicle.mesh.position);
                game.targetVehicle.isThief = true; // drives fast away
            }
            return false;
        }
    },
    {
        id: 6,
        title: "The Plaza Bank Robbery",
        objective: "Trigger the Bank alarm at the Mall and escape to the Village.",
        dialogue: "Time for a big job. The Star Bank inside the Plaza Mall has a vault full of cash. Walk in, grab the loot, but beware: the alarm is silent and police will spawn instantly. Get to the Village safehouse!",
        reward: 800,
        setup: (game) => {
            game.player.mesh.position.set(70, 1, -180);
            game.stage = 'rob';
            
            // Spawn a bike for the escape run
            const bike = new Vehicle(game.scene, new THREE.Vector3(80, 0, -140), false, 'bike');
            game.vehicles.push(bike);
            
            // Vault location inside Mall (x = 80, z = 160) - Upgraded to Pixar-style holographic marker
            game.vaultMarker = new THREE.Group();
            
            // Floating rings (cyan)
            const ringGeo = new THREE.TorusGeometry(1.6, 0.08, 8, 32);
            const ringMat = new THREE.MeshBasicMaterial({ color: 0x00fffc, transparent: true, opacity: 0.6 });
            const ring1 = new THREE.Mesh(ringGeo, ringMat);
            ring1.rotation.x = Math.PI / 2;
            game.vaultMarker.add(ring1);
            
            const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.06, 8, 32), ringMat);
            ring2.rotation.y = Math.PI / 2;
            game.vaultMarker.add(ring2);
            
            // Core rotating crystal
            const crystalGeo = new THREE.OctahedronGeometry(1.1, 0);
            const crystalMat = new THREE.MeshStandardMaterial({
                color: 0x00fffc,
                emissive: 0x00fffc,
                emissiveIntensity: 2.0,
                metalness: 0.9,
                roughness: 0.1,
                transparent: true,
                opacity: 0.85
            });
            const crystal = new THREE.Mesh(crystalGeo, crystalMat);
            crystal.position.y = 0.5;
            game.vaultMarker.add(crystal);
            
            // Floating arrow pointing down (cyan)
            const arrowGeo = new THREE.ConeGeometry(0.5, 1.0, 4);
            arrowGeo.rotateX(Math.PI); // point down
            const arrowMat = new THREE.MeshStandardMaterial({
                color: 0x00fffc,
                emissive: 0x00fffc,
                emissiveIntensity: 2.0
            });
            const arrow = new THREE.Mesh(arrowGeo, arrowMat);
            arrow.position.y = 2.4;
            game.vaultMarker.add(arrow);
            
            crystal.userData = {
                animate: (time) => {
                    crystal.rotation.y = time * 2.0;
                    crystal.rotation.x = time * 0.8;
                    crystal.position.y = 0.5 + Math.sin(time * 3.0) * 0.2;
                    arrow.position.y = 2.4 + Math.sin(time * 3.0) * 0.15;
                    arrow.rotation.y = time * -1.5;
                    ring1.scale.set(1 + Math.sin(time * 2) * 0.1, 1 + Math.sin(time * 2) * 0.1, 1);
                    ring2.rotation.x = time * 1.2;
                }
            };
            
            game.vaultMarker.position.set(80, 1.5, 160);
            game.scene.add(game.vaultMarker);
            game.missionObjectsGroup.add(game.vaultMarker);
            
            game.setObjectiveMarker(game.vaultMarker.position);
            ui.updateMission("Bank Robbery", "Enter the Plaza Mall and hit the Bank vault marker.");
        },
        check: (game) => {
            const playerPos = game.drivingState && game.playerVehicle ? game.playerVehicle.mesh.position : game.player.mesh.position;
            
            if (game.stage === 'rob') {
                if (playerPos.distanceTo(game.vaultMarker.position) < 8.0) {
                    if (game.vaultMarker.parent) {
                        game.vaultMarker.parent.remove(game.vaultMarker);
                    }
                    game.scene.remove(game.vaultMarker);
                    game.vaultMarker = null;
                    game.stage = 'escape';
                    game.addWantedLevel(3); // 3 stars wanted level!
                    // Safehouse location in Village (x = 720, z = 0)
                    game.safehousePos = new THREE.Vector3(720, 0.1, 0);
                    game.setObjectiveMarker(game.safehousePos);
                    ui.updateMission("Bank Robbery", "Escape to the Village Safehouse under heavy police pursuit!");
                }
            } else if (game.stage === 'escape') {
                if (playerPos.distanceTo(game.safehousePos) < 15.0) {
                    game.wantedLevel = 0;
                    game.updateHUD();
                    return true;
                }
            }
            return false;
        }
    },
    {
        id: 7,
        title: "Diner Ambush",
        objective: "Survive and defeat all 6 hitmen at the Diner.",
        dialogue: "We got set up, kid! The rival family knows you hit the bank. They've cornered you at the Diner. Grab your weapon and wipe out all 6 hitmen trying to take you down.",
        reward: 700,
        setup: (game) => {
            // Teleport player directly to Diner
            game.player.mesh.position.set(-80, 1, 67);
            
            // Spawn 6 hitmen surrounding the restaurant
            const spawnPoints = [
                new THREE.Vector3(-90, 1, 50),
                new THREE.Vector3(-70, 1, 50),
                new THREE.Vector3(-95, 1, 70),
                new THREE.Vector3(-65, 1, 70),
                new THREE.Vector3(-80, 1, 85),
                new THREE.Vector3(-90, 1, 85)
            ];
            
            spawnPoints.forEach(pos => {
                const thug = new Enemy(game.scene, pos, 'normal');
                game.enemies.push(thug);
            });
            
            game.setObjectiveMarker(game.player.mesh.position);
            ui.updateMission("Diner Ambush", "Defeat all 6 hitmen surrounding the Diner.");
        },
        check: (game) => {
            const activeEnemies = game.enemies.filter(e => e.active);
            if (activeEnemies.length === 0) {
                return true;
            }
            return false;
        }
    },
    {
        id: 8,
        title: "Airport Exchange",
        objective: "Eliminate the corrupt agents at the hangar.",
        dialogue: "I've set up a trade with some agents at the Airport hangar. Meet the buyer, give him the briefcase, and secure the cash. Watch your back.",
        reward: 900,
        setup: (game) => {
            game.player.mesh.position.set(70, 1, -180);
            
            // Spawn sports car for drive to airport
            const car = new Vehicle(game.scene, new THREE.Vector3(80, 0, -140), false, 'sports');
            game.vehicles.push(car);
            
            // Spawn dealer NPC at Hangar (x = -720, z = -80)
            game.dealerNPC = new Pedestrian(game.scene, new THREE.Vector3(-720, 0.1, -80));
            // Custom suit for dealer
            game.dealerNPC.mesh.traverse(child => {
                if (child.isMesh && child.material && child.material.color) {
                    child.material.color.setHex(0x1a1a1a);
                }
            });
            game.pedestrians.push(game.dealerNPC);
            
            game.stage = 'meet';
            game.setObjectiveMarker(game.dealerNPC.mesh.position);
            ui.updateMission("Airport Exchange", "Drive to the Airport Hangar and meet the dealer.");
        },
        check: (game) => {
            const playerPos = game.drivingState && game.playerVehicle ? game.playerVehicle.mesh.position : game.player.mesh.position;
            
            if (game.stage === 'meet') {
                if (playerPos.distanceTo(game.dealerNPC.mesh.position) < 12.0) {
                    // Deal goes bad!
                    game.scene.remove(game.dealerNPC.mesh);
                    game.dealerNPC.active = false;
                    
                    // Spawn 5 corrupt agents
                    const agentSpawns = [
                        new THREE.Vector3(-735, 1, -95),
                        new THREE.Vector3(-710, 1, -95),
                        new THREE.Vector3(-740, 1, -80),
                        new THREE.Vector3(-705, 1, -80),
                        new THREE.Vector3(-720, 1, -65)
                    ];
                    
                    agentSpawns.forEach(pos => {
                        const agent = new Enemy(game.scene, pos, 'normal');
                        // Custom suit color (grey)
                        agent.mesh.traverse(child => {
                            if (child.isMesh && child.material && child.material.color) {
                                child.material.color.setHex(0x555555);
                            }
                        });
                        game.enemies.push(agent);
                    });
                    
                    game.stage = 'fight';
                    ui.updateMission("Airport Exchange", "It's a trap! Defeat the 5 corrupt agents.");
                    audio.playImpactSound();
                }
            } else if (game.stage === 'fight') {
                const activeEnemies = game.enemies.filter(e => e.active);
                if (activeEnemies.length === 0) {
                    return true;
                }
            }
            return false;
        }
    },
    {
        id: 9,
        title: "VIP Escort",
        objective: "Escort the VIP Limo from the Airport to the Office.",
        dialogue: "We've got a VIP landing. He's in the Limo at the Airport runway. You need to escort him back to the Office safely. Gangsters are going to try to ram him off the road. Protect the VIP!",
        reward: 1000,
        setup: (game) => {
            game.player.mesh.position.set(70, 1, -180);
            
            // Spawn Limo (Special black car) at Airport (x = -680, z = -80)
            game.vipVehicle = new Vehicle(game.scene, new THREE.Vector3(-680, 0, -80), false, 'car');
            game.vipVehicle.spawnDriver();
            game.vipVehicle.mesh.traverse(child => {
                if (child.isMesh && child.material && child.material.color) {
                    child.material.color.setHex(0x111111);
                }
            });
            game.vehicles.push(game.vipVehicle);
            
            // Spawn 2 Gang Chase Vehicles nearby
            const g1 = new Vehicle(game.scene, new THREE.Vector3(-650, 0, -60), true, 'sports');
            g1.spawnDriver();
            game.vehicles.push(g1);
            
            const g2 = new Vehicle(game.scene, new THREE.Vector3(-650, 0, -100), true, 'sports');
            g2.spawnDriver();
            game.vehicles.push(g2);
            
            game.setObjectiveMarker(game.vipVehicle.mesh.position);
            ui.updateMission("VIP Escort", "Head to the Airport and escort the VIP Limo.");
        },
        check: (game) => {
            if (!game.vipVehicle || !game.vipVehicle.active) {
                game.player.health = 0; // Fail!
                return false;
            }
            
            // Update VIP waypoints to lead them to the office
            game.vipVehicle.waypoints = [new THREE.Vector3(80, 0, -160)];
            game.vipVehicle.currentWaypoint = 0;
            
            // Highlight limo
            game.setObjectiveMarker(game.vipVehicle.mesh.position);
            
            const distToOffice = game.vipVehicle.mesh.position.distanceTo(new THREE.Vector3(80, 0, -160));
            if (distToOffice < 15.0) {
                return true;
            }
            return false;
        }
    },
    {
        id: 10,
        title: "Rooftop Snipe",
        objective: "Eliminate the 5 rooftop snipers at the Plaza block.",
        dialogue: "Rival snipers are locking down the Plaza Mall rooftops, making it impossible to move cash. Get up there, climb the structural platforms, and eliminate all 5 snipers.",
        reward: 1100,
        setup: (game) => {
            game.player.mesh.position.set(80, 1, 120);
            
            // Spawn 5 high platforms and snipers on them
            const platMat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.8 });
            
            const points = [
                { x: 50, y: 8, z: 130 },
                { x: 110, y: 12, z: 130 },
                { x: 50, y: 15, z: 190 },
                { x: 110, y: 18, z: 190 },
                { x: 80, y: 22, z: 160 }
            ];
            
            points.forEach((pt, i) => {
                // Platform structure
                const p = new THREE.Mesh(new THREE.BoxGeometry(6, 1, 6), platMat);
                p.position.set(pt.x, pt.y, pt.z);
                game.scene.add(p);
                game.colliders.push(new THREE.Box3().setFromObject(p));
                game.missionObjectsGroup.add(p);
                
                // Sniper Enemy
                const sniper = new Enemy(game.scene, new THREE.Vector3(pt.x, pt.y + 1, pt.z), 'normal');
                sniper.speed = 0; // static guard
                game.enemies.push(sniper);
            });
            
            game.setObjectiveMarker(new THREE.Vector3(80, 0, 160));
            ui.updateMission("Rooftop Snipe", "Climb the platforms at the Plaza block and defeat all 5 snipers.");
        },
        check: (game) => {
            const activeEnemies = game.enemies.filter(e => e.active);
            if (activeEnemies.length === 0) {
                return true;
            }
            return false;
        }
    },
    {
        id: 11,
        title: "Rival Kingpin",
        objective: "Defeat the Rival Boss at his Village cottage.",
        dialogue: "This is it, kid. The head of the snake. The Rival Kingpin is hiding out at his cottage in the Village, past the truss bridge. Take all the firepower you have, go there, and end his reign once and for all.",
        reward: 2000,
        setup: (game) => {
            // Spawn player at bridge entrance
            game.player.mesh.position.set(600, 1, 0);
            
            // Spawn sports car for bridge crossing
            const sports = new Vehicle(game.scene, new THREE.Vector3(610, 0, 0), false, 'sports');
            game.vehicles.push(sports);
            
            // Spawn Boss at Village (x = 720, z = 40)
            game.boss = new Enemy(game.scene, new THREE.Vector3(720, 1, 40), 'boss');
            game.enemies.push(game.boss);
            
            game.setObjectiveMarker(game.boss.mesh.position);
            ui.updateMission("Rival Kingpin", "Cross the bridge to the Village and defeat the Kingpin Boss.");
        },
        check: (game) => {
            if (game.boss && !game.boss.active) {
                return true;
            }
            return false;
        }
    }
];

export class MissionManager {
    constructor() {
        this.currentMissionIndex = parseInt(localStorage.getItem('operation_sunshine_save')) || 0;
        if (this.currentMissionIndex >= MISSION_DATA.length) {
            this.currentMissionIndex = 0; // Reset if completed
        }
    }
    
    saveProgress() {
        localStorage.setItem('operation_sunshine_save', this.currentMissionIndex.toString());
    }
    
    getCurrentMission() {
        if (this.currentMissionIndex < MISSION_DATA.length) {
            return MISSION_DATA[this.currentMissionIndex];
        }
        return null;
    }
    
    completeMission() {
        this.currentMissionIndex++;
        this.saveProgress();
    }
}
