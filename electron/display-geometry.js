// The renderer uses the first display for native resolution. Electron's
// enumeration order can put a secondary screen there after a hot plug.
export function listDisplays(screen) {
    const primary = screen.getPrimaryDisplay();
    const others = screen.getAllDisplays().filter((display) => display.id !== primary.id);
    return [primary, ...others].map((display) => ({
        id: display.id,
        bounds: display.bounds,
        workArea: display.workArea,
        scaleFactor: display.scaleFactor,
        rotation: display.rotation,
        internal: display.internal,
        displayFrequency: display.displayFrequency,
    }));
}

export function borderlessBounds(screen, resolution) {
    const area = screen.getPrimaryDisplay().workArea;
    const { width, height } = resolution ?? area;
    // Work area coordinates already account for taskbars and display scale.
    return { x: area.x, y: area.y, width, height };
}
