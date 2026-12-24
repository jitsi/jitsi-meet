import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../redux/ReducerRegistry';

import {
    REGISTER_SOUND,
    UNREGISTER_SOUND,
    _ADD_AUDIO_ELEMENT,
    _REMOVE_AUDIO_ELEMENT
} from './actionTypes';
import './reducer';

type ISoundsState = IReduxState['features/base/sounds'];

describe('Sounds Reducer Unit Tests', () => {
    const reducer: Reducer<ISoundsState> = ReducerRegistry._elements['features/base/sounds'];

    it('returns an empty Map by default', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state).toBeInstanceOf(Map);
        expect(state.size).toBe(0);
    });

    it('ignores unknown actions', () => {
        const initial: ISoundsState = new Map([ [ 'sound-1', { src: 'a.mp3' } ] ]);

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('registers a sound on REGISTER_SOUND while preserving existing entries', () => {
        const existing = { src: 'a.mp3' };
        const initial: ISoundsState = new Map([ [ 'sound-1', existing ] ]);
        const options = { loop: true };

        const state = reducer(initial, {
            options,
            soundId: 'sound-2',
            src: 'b.mp3',
            type: REGISTER_SOUND
        });

        expect(state).not.toBe(initial);
        expect(state.get('sound-1')).toBe(existing);
        expect(state.get('sound-2')).toStrictEqual({
            options,
            src: 'b.mp3'
        });
        expect(initial.has('sound-2')).toBe(false);
    });

    it('unregisters only the specified sound on UNREGISTER_SOUND', () => {
        const kept = { src: 'a.mp3' };
        const initial: ISoundsState = new Map([
            [ 'sound-1', kept ],
            [ 'sound-2', { src: 'b.mp3' } ]
        ]);

        const state = reducer(initial, {
            soundId: 'sound-2',
            type: UNREGISTER_SOUND
        });

        expect(state.has('sound-2')).toBe(false);
        expect(state.get('sound-1')).toBe(kept);
        expect(initial.has('sound-2')).toBe(true);
    });

    it('adds and removes audioElement for a registered sound', () => {
        const audioElement = {
            currentTime: 0,
            pause: () => undefined,
            play: () => Promise.resolve(),
            setVolume: () => undefined,
            stop: () => undefined
        };
        const initial: ISoundsState = new Map([
            [ 'sound-1', {
                options: { loop: false },
                src: 'a.mp3'
            } ]
        ]);

        const withElement = reducer(initial, {
            audioElement,
            soundId: 'sound-1',
            type: _ADD_AUDIO_ELEMENT
        });

        expect(withElement.get('sound-1')).toStrictEqual({
            audioElement,
            options: { loop: false },
            src: 'a.mp3'
        });
        expect(withElement.get('sound-1')?.audioElement).toBe(audioElement);
        expect(initial.get('sound-1')).not.toHaveProperty('audioElement');

        const removed = reducer(withElement, {
            soundId: 'sound-1',
            type: _REMOVE_AUDIO_ELEMENT
        });

        expect(removed.get('sound-1')).toStrictEqual({
            options: { loop: false },
            src: 'a.mp3'
        });
        expect(withElement.get('sound-1')?.audioElement).toBe(audioElement);
    });

    it('leaves entries untouched when adding an audioElement for an unknown soundId', () => {
        const existing = { src: 'a.mp3' };
        const initial: ISoundsState = new Map([ [ 'sound-1', existing ] ]);

        const state = reducer(initial, {
            audioElement: {},
            soundId: 'missing',
            type: _ADD_AUDIO_ELEMENT
        });

        expect(state.size).toBe(1);
        expect(state.get('sound-1')).toBe(existing);
    });

    it('replaces a registered sound and drops its audioElement on REGISTER_SOUND', () => {
        const audioElement = {
            currentTime: 0,
            pause: () => undefined,
            play: () => undefined,
            stop: () => undefined
        };
        const initial: ISoundsState = new Map([
            [ 'sound-1', {
                audioElement,
                options: { loop: true },
                src: 'a.mp3'
            } ]
        ]);

        const state = reducer(initial, {
            options: {},
            soundId: 'sound-1',
            src: 'a_fr.mp3',
            type: REGISTER_SOUND
        });

        expect(state.size).toBe(1);
        expect(state.get('sound-1')).toStrictEqual({
            options: {},
            src: 'a_fr.mp3'
        });
    });

    it('does not add an entry when removing the audioElement of an unregistered sound', () => {
        const existing = { src: 'a.mp3' };
        const initial: ISoundsState = new Map([ [ 'sound-1', existing ] ]);

        const state = reducer(initial, {
            soundId: 'missing',
            type: _REMOVE_AUDIO_ELEMENT
        });

        expect(state.size).toBe(1);
        expect(state.get('sound-1')).toBe(existing);
    });
});
