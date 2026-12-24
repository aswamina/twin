import { useSyncExternalStore } from 'react';

// The picture that a visitor picks for their own side of the chat. It stays in
// their browser (localStorage) and is never sent to the server.

const STORAGE_KEY = 'twin-visitor-avatar';
const SIZE = 200; // Pictures are saved as 200x200 JPEGs, which are well under 100 KB
const MAX_UPLOAD_MB = 10;

export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

let current: string | null | undefined; // undefined until read from localStorage
const listeners = new Set<() => void>();

function read(): string | null {
    if (current === undefined) {
        try {
            current = localStorage.getItem(STORAGE_KEY);
        } catch {
            current = null; // Storage is blocked, so the picture lasts until the page is closed
        }
    }
    return current;
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function save(avatar: string | null) {
    current = avatar;
    try {
        if (avatar) localStorage.setItem(STORAGE_KEY, avatar);
        else localStorage.removeItem(STORAGE_KEY);
    } catch {
        // Storage is blocked or full: keep the picture for this visit only
    }
    listeners.forEach(listener => listener());
}

/** The visitor's picture as a data URL, or null if they have not picked one. */
export function useVisitorAvatar() {
    return useSyncExternalStore(subscribe, read, () => null);
}

export function removeVisitorAvatar() {
    save(null);
}

/** Crops the picture to a square, shrinks it and saves it. Throws an Error with a message for the visitor. */
export async function uploadVisitorAvatar(file: File) {
    if (!ACCEPTED_TYPES.includes(file.type)) {
        throw new Error('Please choose a PNG, JPEG or WebP picture.');
    }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
        throw new Error(`Please choose a picture smaller than ${MAX_UPLOAD_MB} MB.`);
    }

    const url = URL.createObjectURL(file);
    try {
        const image = new window.Image();
        image.src = url;
        await image.decode();

        const canvas = document.createElement('canvas');
        canvas.width = SIZE;
        canvas.height = SIZE;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('No canvas');

        const side = Math.min(image.naturalWidth, image.naturalHeight);
        const left = (image.naturalWidth - side) / 2;
        const top = (image.naturalHeight - side) / 2;
        context.fillStyle = 'white'; // JPEG has no transparency
        context.fillRect(0, 0, SIZE, SIZE);
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, left, top, side, side, 0, 0, SIZE, SIZE);

        save(canvas.toDataURL('image/jpeg', 0.85));
    } catch {
        throw new Error('That picture could not be read. Please try another one.');
    } finally {
        URL.revokeObjectURL(url);
    }
}
