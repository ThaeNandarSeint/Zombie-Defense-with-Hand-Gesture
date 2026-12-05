import type { BossDefinition, Costume, ZombieConfig, ZombieType } from '../../types/zombie';

export const ZOMBIES: Record<ZombieType, ZombieConfig> = {
  normal: { type: 'normal', name: 'Shambler', hp: 70, speed: 0.07, damage: 8, attackInterval: 1.3, points: 100, size: 1, skin: '#7fb24a', shirt: '#5b6b8c', pants: '#3b3f4a' },
  fast: { type: 'fast', name: 'Sprinter', hp: 45, speed: 0.13, damage: 5, attackInterval: 0.8, points: 150, size: 0.88, skin: '#a7c94f', shirt: '#c2413b', pants: '#2c2f38' },
  tank: { type: 'tank', name: 'Chonker', hp: 320, speed: 0.04, damage: 18, attackInterval: 1.8, points: 250, size: 1.45, skin: '#6e8f5e', shirt: '#4a3b2f', pants: '#2b2b2b' },
  exploding: { type: 'exploding', name: 'Boomer', hp: 60, speed: 0.08, damage: 24, attackInterval: 1, points: 200, size: 1.08, skin: '#c98a3b', shirt: '#7a2e1a', pants: '#3a2a1a' },
  boss: { type: 'boss', name: 'Boss', hp: 2400, speed: 0.035, damage: 20, attackInterval: 2, points: 1000, size: 2.3, skin: '#8a5fb0', shirt: '#2d2a44', pants: '#1c1a2a' },
};

export const COSTUMES: Costume[] = ['party_hat', 'traffic_cone', 'chef_hat', 'bow_tie', 'tutu', 'headphones', 'propeller'];

export const BOSSES: BossDefinition[] = [
  {
    name: 'Big Gary',
    title: 'Former Gym Teacher',
    hp: 2200,
    skin: '#8fae5a',
    shirt: '#c43b3b',
    costume: 'headphones',
    hitLines: ['OUCH!', 'MY ABS!', 'NOT THE FACE!', 'RUDE!', 'I SKIPPED LEG DAY!'],
  },
  {
    name: 'Madame Gnasher',
    title: 'Queen of the Mall',
    hp: 3200,
    skin: '#b07ac4',
    shirt: '#e0a43a',
    costume: 'crown',
    hitLines: ['HOW DARE YOU!', 'MY CROWN!', 'I WANT A MANAGER!', 'EEK!', 'NOT MY TIARA!'],
  },
  {
    name: 'Dr. Brainfreeze',
    title: 'Mad Lab Escapee',
    hp: 4400,
    skin: '#5fb0a6',
    shirt: '#e8e8f0',
    costume: 'propeller',
    hitLines: ['FASCINATING!', 'FOR SCIENCE!', 'MY HYPOTHESIS!', 'PEER REVIEW THIS!', 'OW, DATA!'],
  },
];

/** Each zombie spawn-chance for silly behaviour. */
export const FUNNY = {
  danceChance: 0.12,
  waveChance: 0.1,
  sunglassesChance: 0.15,
  costumeChance: 0.25,
  laughOnReloadChance: 0.55,
};
