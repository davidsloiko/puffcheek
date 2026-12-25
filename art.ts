const tile =
	"M64 0H136C194 0 200 6 200 64V136C200 194 194 200 136 200H64C6 200 0 194 0 136V64C0 6 6 0 64 0Z";

const half = {
	cheek:
		"M160 84C176 88 188 101 187 119C186 138 168 149 148 146C132 143 121 134 117 122C131 121 143 113 148 101C150 95 153 88 160 84Z",
	ear: "M127 53C122 41 128 27 142 24C158 21 171 33 170 48C169 58 163 66 155 70C154 67 152 64 150 62C158 57 162 49 159 41C155 33 144 31 138 37C134 41 133 47 135 52C132 52 129 52 127 53Z",
	side: "M128 157C142 160 156 158 168 151C177 165 183 188 185 232H164C163 200 152 172 128 157Z",
	muzzle: "M100 95C108 95 114 99 115.5 106C117 115 110 122 100 123Z",
	eye: "M118 87C118 78 124 73 131 74C139 75 143 82 142 89C141 97 134 101 127 99C121 97 118 93 118 87Z",
	pupil:
		"M120 86.5C120 80 124.5 76.5 130 77C136 78 139 83 138 88.5C137 94.5 132 97 127 95.5C122.5 94 120 91 120 86.5Z",
	paw: "M102 170C103 162 111 158 119 160C128 162 133 169 131 177C129 184 120 187 112 185C105 183 101 177 102 170Z",
	toes: "M111 178V184.5M118.5 179V185",
};

const nose =
	"M92 101C95 99 105 99 108 101C110 103 108 106 106 108L102 111C101 112 99 112 98 111L94 108C92 106 90 103 92 101Z";

const mouth =
	"M100 111V114.5M100 114.5C97.5 118 93 118 90.5 116M100 114.5C102.5 118 107 118 109.5 116";

const seed =
	"M0-17C7-9 11-1 10 6C9 13 5 17 0 17C-5 17-9 13-10 6C-11-1-7-9 0-17Z";

const stripes = "M0-7V9M-4.5-1V8M4.5-1V8";

const both = (inside: string) =>
	`${inside}<g transform="matrix(-1 0 0 1 200 0)">${inside}</g>`;

const drawing = (back: string, front: string) => {
	const fill = (path: string, color: string) =>
		`<path fill="${color}" d="${path}"/>`;
	const line = (path: string, color: string, width: number) =>
		`<path fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" d="${path}"/>`;
	const glint = (x: number) =>
		`<circle fill="${front}" cx="${x}" cy="82.5" r="3.2"/>`;
	const white = [half.cheek, half.ear, half.muzzle, half.side, half.eye];
	return `<clipPath id="tile"><path d="${tile}"/></clipPath><g clip-path="url(#tile)">${fill("M0 0H200V200H0Z", back)}<g transform="translate(10 14) scale(.9)">${both(white.map((path) => fill(path, front)).join("") + fill(half.pupil, back) + fill(half.paw, front) + line(half.toes, back, 2.6))}${glint(132.5)}${glint(73.5)}${fill(nose, back)}${line(mouth, back, 2.7)}<g transform="translate(164 118) rotate(16) scale(1.02)">${fill(seed, back)}${line(stripes, front, 1.9)}</g></g></g>`;
};

export const logo = `<svg class="mark" viewBox="0 0 200 200" aria-hidden="true">${drawing("var(--main)", "#fff")}</svg>`;
