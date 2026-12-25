//! Christmas mode (`--xmas`, not in the original): a Santa hat on Keen's
//! helmet and slow snowfall in the levels and on the world map. Only
//! drawing: nothing here touches the game's state or its random numbers, so
//! demos stay in sync.
//!
//! The hat is drawn on top of Keen's sprites (whatever the graphics pack or
//! the player's colors) at a position given per sprite; the snow is a
//! function of the time and the camera, each flake has fixed parameters.

use super::video::Surface;
use crate::assets::graphics::Image;
use HatKind::*;

/// The music of the Christmas mode, played instead of the levels' and the
/// world map's (`SoundManager::start_xmas_music`): MIDI file and its volume
/// relative to the converted songs. Not in the browser (no SoundFont there).
#[cfg(not(target_arch = "wasm32"))]
pub const SONGS: &[(&[u8], f32)] = &[
    (include_bytes!("../../packs/xmas/jingle-bells.mid"), 0.5),
    (include_bytes!("../../packs/xmas/jingle_bells_xmas_seq_harry_todd_jinglebells_ht.mid"), 0.6),
];
#[cfg(target_arch = "wasm32")]
pub const SONGS: &[(&[u8], f32)] = &[];

/// How a sprite wears the hat; the tip hangs behind the head.
#[derive(Clone, Copy, PartialEq, Debug)]
enum HatKind {
    /// looking right (or to the front)
    Right,
    Left,
    /// somersault: the top of the head points left / right
    LieLeft,
    LieRight,
    /// looking down: the hat from above, all over the helmet
    Down,
    /// the small Keen of the world maps, whose helmet itself turns into the
    /// hat (`map_hat`; only the top of the helmet is used)
    Small,
}

/// Sprite number, middle and top of the helmet in the sprite (higher where
/// Keen looks up, so that the hat leaves his eyes free), hat.
type Hat = (u16, i8, i8, HatKind);

/// Keen in the levels (sprite numbers of Keen 6, see `hat_of`).
const KEEN: &[Hat] = &[
    (6, 12, 0, Right), (7, 15, 1, Right), (8, 14, 1, Right), (9, 11, 1, Right), (10, 14, 1, Right),
    (11, 9, 0, Right), (12, 9, 0, Right), (13, 13, 0, Right), (14, 12, 0, Left), (15, 8, 1, Left),
    (16, 9, 1, Left), (17, 12, 1, Left), (18, 9, 1, Left), (19, 14, 0, Left), (20, 14, 0, Left),
    (21, 12, 0, Left), (22, 12, -3, Right), (23, 12, 0, Right), (24, 12, 0, Right), (25, 11, -1, Right),
    (26, 12, 0, Right), (27, 12, 0, Right), (28, 10, 0, Right), (29, 9, 0, Right), (30, 13, -2, Right),
    (31, 15, 0, Right), (32, 15, 0, Right), (33, 14, 0, Right), (34, 13, 0, Right), (35, 12, 0, Down),
    (36, 12, 1, Down), (37, 15, 0, Right), (38, 9, 0, Right), (39, 12, -1, Right), (43, 19, 1, Left),
    (44, 19, 0, Left), (45, 15, 0, Right), (46, 13, 6, Right), (47, 11, 6, Right), (48, 12, 1, Right),
    (49, 12, 1, Right), (56, 10, 1, Right), (57, 10, 1, Right), (58, 12, 1, Right), (59, 12, 1, Right),
    (60, 9, 0, Right), (61, 13, 0, Left), (62, 17, 0, Right), (63, 12, 1, Left), (64, 12, 1, Left),
    (65, 12, 1, Left), (66, 13, 6, Left), (67, 10, 6, Right), (68, 10, 0, Right), (69, 14, 0, Left),
    (70, 21, 0, Left), (71, 12, 1, Right), (72, 14, 0, Right), (73, 14, 0, Right), (74, 14, 2, Right),
    (75, 13, 0, Right), (76, 13, 0, Right), (77, 10, 4, Right), (78, 6, 4, Left), (79, 11, 1, Right),
    (80, 4, 8, LieLeft), (81, 17, 0, Right), (82, 7, 0, Right), (83, 10, 1, Left), (84, 19, 7, LieRight),
    (85, 6, 0, Left), (86, 9, 0, Left), (87, 12, 1, Right), (88, 11, 1, Right), (89, 11, 1, Left),
    (90, 12, 1, Left),
];
/// The small Keen of the world maps; Keen 4: also under water and in the
/// story, Keen 6: on the rope.
const MAP4: &[Hat] = &[
    (130, 6, 0, Small), (131, 5, 0, Small), (132, 6, 0, Small), (133, 6, 0, Small), (134, 5, 0, Small),
    (135, 5, 0, Small), (136, 5, 0, Small), (137, 5, 0, Small), (138, 5, 0, Small), (139, 5, 0, Small),
    (140, 5, 0, Small), (141, 5, 0, Small), (142, 5, 0, Small), (143, 4, 0, Small), (144, 5, 0, Small),
    (145, 4, 0, Small), (146, 4, 0, Small), (147, 4, 0, Small), (148, 4, 0, Small), (149, 4, 0, Small),
    (150, 4, 0, Small), (151, 4, 0, Small), (152, 4, 0, Small), (153, 4, 0, Small), (154, 6, 0, Small),
    (155, 5, 0, Small), (156, 7, 0, Small), (157, 5, 0, Small), (158, 8, 0, Small), (159, 5, 0, Small),
    (160, 6, 1, Small), (161, 5, 0, Small), (162, 6, 0, Small), (163, 8, 0, Small), (164, 4, 0, Small),
    (165, 6, 0, Small), (166, 7, 0, Small), (167, 6, 1, Small), (168, 5, 0, Small), (169, 5, 0, Small),
    (170, 4, 0, Small), (171, 4, 0, Small), (172, 19, 4, Small), (173, 19, 4, Small), (185, 6, 0, Left),
    (186, 6, 0, Left), (187, 33, 0, Right), (188, 33, 0, Right), (189, 21, 0, Right), (190, 10, 0, Right),
    (395, 11, 0, Right), (396, 6, 0, Right),
];
const MAP5: &[Hat] = &[
    (140, 7, 0, Small), (141, 7, 2, Small), (142, 7, 0, Small), (143, 7, 0, Small), (144, 7, 2, Small),
    (145, 7, 0, Small), (146, 7, 0, Small), (147, 7, 0, Small), (148, 6, 0, Small), (149, 7, 0, Small),
    (150, 7, 0, Small), (151, 6, 0, Small), (152, 7, 0, Small), (153, 7, 0, Small), (154, 7, 0, Small),
    (155, 7, 0, Small), (156, 7, 0, Small), (157, 7, 0, Small), (158, 7, 0, Small), (159, 7, 0, Small),
    (160, 7, 0, Small), (161, 6, 0, Small), (162, 6, 0, Small), (163, 6, 0, Small), (164, 6, 0, Small),
    (165, 5, 0, Small),
];
const MAP6: &[Hat] = &[
    (138, 7, 0, Small), (139, 7, 2, Small), (140, 7, 0, Small), (141, 7, 0, Small), (142, 7, 2, Small),
    (143, 7, 0, Small), (144, 7, 0, Small), (145, 7, 0, Small), (146, 6, 0, Small), (147, 7, 0, Small),
    (148, 7, 0, Small), (149, 6, 0, Small), (150, 7, 0, Small), (151, 7, 0, Small), (152, 7, 0, Small),
    (153, 7, 0, Small), (154, 7, 0, Small), (155, 7, 0, Small), (156, 7, 0, Small), (157, 7, 0, Small),
    (158, 7, 0, Small), (159, 6, 0, Small), (160, 6, 0, Small), (161, 6, 0, Small), (162, 6, 0, Small),
    (163, 5, 0, Small), (175, 6, 0, Small), (176, 7, 1, Small), (177, 6, 4, Small), (178, 6, 4, Small),
    (181, 11, 4, Small),
];

/// Hat pictures: K black, R red, D dark red, W white. The hat starts where
/// the helmet does and ends above the eyes.
const BIG: &[&str] = &[
    "....KKKKKKK....",
    "..KKRRRRRRRKK..",
    ".KRRDRRRRRRRRK.",
    "KWWKDDRRRRRRRRK",
    "WWWWKWWWWWWWWWK",
    "KWWKWWWWWWWWWWW",
    ".KK............",
];
const DOWN: &[&str] = &[
    "......KKKKKK....",
    "....KKRRRRRRKK..",
    "...KRRRRRRRRRRK.",
    "..KRDRRRRRRRRRRK",
    ".KRDRRRRRRRRRRRK",
    "KWWKRRRRRRRRRRRK",
    "WWWWKRRRRRRRRRRK",
    "KWWKWWWWWWWWWWWK",
    ".KKWWWWWWWWWWWWK",
    "...KWWW....WWWK.",
];
/// the pixel of BIG / DOWN that is placed on the helmet's middle and top
const BIG_AT: (i32, i32) = (9, 1);
const DOWN_AT: (i32, i32) = (9, 1);

/// Keen's sprites leaving through a door get darker (number in `KEEN`,
/// brightness of the hat in percent).
const DOOR_SHADE: &[(u16, u32)] = &[(74, 75), (75, 45), (76, 25)];

/// The hat of sprite `idx` and its brightness.
fn hat_of(episode: u32, idx: usize) -> Option<(Hat, u32)> {
    // Keen's own sprites are the same in all episodes, but for one more in
    // Keen 4 (35) and in Keen 5 (37)
    let k = match (episode, idx) {
        (4, 35) | (5, 37) => 23,
        (4, 36..=39) | (5, 38..=40) | (5, 44..=91) => idx - 1,
        (5, 41..=43) => return None,
        _ => idx,
    };
    let (table, n) = match episode {
        _ if k <= 90 => (KEEN, k),
        4 => (MAP4, idx),
        5 => (MAP5, idx),
        _ => (MAP6, idx),
    };
    let i = table.binary_search_by_key(&n, |h| h.0 as usize).ok()?;
    let shade = DOOR_SHADE.iter().find(|s| table[i].0 == s.0).map_or(100, |s| s.1);
    Some((table[i], shade))
}

/// Draws the hat of sprite `idx` of `episode`, whose top left corner is at
/// physical (px, py); `img`: its original graphics (for the small Keen);
/// `white`: as a white shape, like the sprite.
pub fn draw_hat(s: &mut Surface, episode: u32, idx: usize, img: Option<&Image>, px: i32, py: i32, white: bool) {
    let Some(((_, hx, hy, kind), shade)) = hat_of(episode, idx) else { return };
    let (art, (ax, ay)) = match kind {
        Small => {
            let scale = s.scale as i32;
            for (x, y, rgb) in img.map(|i| map_hat(i, hy as i32)).unwrap_or_default() {
                s.fill_phys(px + x * scale, py + y * scale, scale, scale, if white { 0xffffff } else { rgb }, 255);
            }
            return;
        }
        Down => (DOWN, DOWN_AT),
        _ => (BIG, BIG_AT),
    };
    let (w, h) = (art[0].len() as i32, art.len() as i32);
    let scale = s.scale;
    for (y, row) in art.iter().enumerate() {
        for (x, c) in row.bytes().enumerate() {
            let rgb: u32 = match c {
                b'K' => 0x000000,
                b'R' => 0xff5555,
                b'D' => 0xaa0000,
                b'W' => 0xffffff,
                _ => continue,
            };
            let rgb = if white { 0xffffff } else { [16, 8, 0].iter().fold(0, |o, &b| o | (((rgb >> b) & 0xff) * shade / 100) << b) };
            let (x, y) = (x as i32, y as i32);
            // offset from the anchor, mirrored or turned by 90 degrees
            // (the hat of a lying head sits 2 pixels further out)
            let (dx, dy) = match kind {
                Right | Down | Small => (x - ax, y - ay),
                Left => (ax - x, y - ay),
                LieLeft => (y - ay - 2, ax - x),
                LieRight => (ay + 2 - y, x - ax),
            };
            debug_assert!(x < w && y < h);
            let at = |p: i32, v: i32| p + v * scale as i32;
            s.fill_phys(at(px, hx as i32 + dx), at(py, hy as i32 + dy), scale as i32, scale as i32, rgb, 255);
        }
    }
}

/// The hat of the small Keen: the pixels of his helmet (from line `top` of
/// the original sprite on) in red with a white brim, and a pompom at the
/// left. His head is turned another way in almost every sprite, so this
/// covers the whole helmet and leaves the face free. (x, y, color).
fn map_hat(img: &Image, top: i32) -> Vec<(i32, i32, u32)> {
    const HEAD: i32 = 11; // lines
    let (w, h) = (img.width as i32, img.height as i32);
    let inside = |x: i32, y: i32| x >= 0 && x < w && y >= top && y < h.min(top + HEAD);
    let color = |x: i32, y: i32| if inside(x, y) { img.pixels[(y * w + x) as usize] } else { 255 };
    // yellow, green, light green
    let helmet = |x: i32, y: i32| matches!(color(x, y), 14 | 2 | 10);
    let mut hat = vec![false; (w * h) as usize];
    let is = |hat: &[bool], x: i32, y: i32| inside(x, y) && hat[(y * w + x) as usize];
    let spots: Vec<(i32, i32)> = (0..h).flat_map(|y| (0..w).map(move |x| (x, y))).collect();
    for &(x, y) in &spots {
        hat[(y * w + x) as usize] = helmet(x, y);
    }
    // the white of the stripes and the black dot on the side: between
    // helmet pixels (the white of the face isn't)
    for _ in 0..2 {
        for &(x, y) in &spots {
            let between = |(a, b): (i32, i32)| is(&hat, x - a, y - b) && is(&hat, x + a, y + b);
            if matches!(color(x, y), 0 | 7 | 15) && [(1, 0), (0, 1), (1, 1), (1, -1)].into_iter().any(between) {
                hat[(y * w + x) as usize] = true;
            }
        }
    }
    let on = |x: i32, y: i32| is(&hat, x, y);
    let mut out: Vec<(i32, i32, u32)> = Vec::new();
    let (mut left, mut first) = (w, h);
    for &(x, y) in spots.iter().filter(|p| on(p.0, p.1)) {
        out.push((x, y, if on(x, y + 1) { 0xff5555 } else { 0xffffff }));
        (left, first) = (left.min(x), first.min(y));
    }
    if out.is_empty() {
        return out;
    }
    for (y, row) in [".KK.", "KWWK", "KWWK", ".KK."].iter().enumerate() {
        for (x, c) in row.bytes().enumerate() {
            let (x, y) = (left - 3 + x as i32, first + 1 + y as i32);
            if c != b'.' && !on(x, y) {
                out.push((x, y, if c == b'W' { 0xffffff } else { 0 }));
            }
        }
    }
    out
}

/// `draw_hat` for a sprite texture of its own (multiplayer: the dazed Keen
/// of Keen 6, drawn in every episode).
pub fn draw_stunned_hat(s: &mut Surface, px: i32, py: i32) {
    draw_hat(s, 6, 39, None, px, py, false);
}

/// The picture is drawn at least this much finer than the original's 320x200
/// (the graphics just get bigger pixels), so that the flakes can be round.
pub const MIN_SCALE: usize = 4;

/// One flake per this many logical pixels of the view.
const AREA_PER_FLAKE: i32 = 420;
/// Flakes leave the view completely before they come back on the other side.
const MARGIN: f32 = 8.0;

/// Fixed pseudo random number 0..1 of flake `i`.
fn rnd(i: u32, salt: u32) -> f32 {
    let mut h = i.wrapping_mul(0x9e37_79b1) ^ salt.wrapping_mul(0x85eb_ca6b);
    h = (h ^ (h >> 15)).wrapping_mul(0x2c1b_3c6d);
    h = (h ^ (h >> 12)).wrapping_mul(0x297a_2d39);
    ((h ^ (h >> 15)) & 0xffff) as f32 / 65536.0
}

/// Position (logical pixels in the view), radius and opacity (0..1) of flake
/// `i` after `t` seconds, for a camera at (camx, camy) pixels.
fn flake(i: u32, t: f32, w: i32, h: i32, camx: i32, camy: i32) -> (f32, f32, f32, f32) {
    // near flakes are bigger, brighter and faster and move more with the
    // camera; most are far away
    let near = rnd(i, 1).powi(2);
    let depth = 0.5 + 0.5 * near;
    let fall = 11.0 + 15.0 * near + 5.0 * rnd(i, 2);
    let sway = 3.0 + 7.0 * rnd(i, 3);
    let swing = (t * (0.35 + 0.5 * rnd(i, 4)) + rnd(i, 5) * std::f32::consts::TAU).sin();
    let (sw, sh) = (w as f32 + 2.0 * MARGIN, h as f32 + 2.0 * MARGIN);
    let x = rnd(i, 6) * sw + sway * swing - camx as f32 * depth;
    let y = rnd(i, 7) * sh + fall * t - camy as f32 * depth;
    (x.rem_euclid(sw) - MARGIN, y.rem_euclid(sh) - MARGIN, 0.6 + 1.4 * near, 0.6 + 0.4 * near)
}

/// Draws the snow over the whole surface: `tics` = time it has been snowing
/// (70 per second), (camx, camy) = the camera in pixels.
pub fn draw_snow(s: &mut Surface, tics: i32, camx: i32, camy: i32) {
    let (w, h) = (s.logical_w() as i32, s.logical_h() as i32);
    let scale = s.scale as f32;
    let t = tics as f32 / 70.0;
    for i in 0..(w * h / AREA_PER_FLAKE) as u32 {
        let (x, y, r, a) = flake(i, t, w, h, camx, camy);
        // a round flake with soft edges: each physical pixel is covered as
        // far as the disc reaches into it
        let (cx, cy, r) = (x * scale, y * scale, r * scale);
        for yy in (cy - r - 0.5).floor() as i32..=(cy + r + 0.5).floor() as i32 {
            for xx in (cx - r - 0.5).floor() as i32..=(cx + r + 0.5).floor() as i32 {
                let dist = (xx as f32 + 0.5 - cx).hypot(yy as f32 + 0.5 - cy);
                let cover = (r - dist + 0.5).clamp(0.0, 1.0);
                if cover > 0.0 {
                    s.fill_phys(xx, yy, 1, 1, 0xffffff, (a * cover * 255.0) as u32);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn songs_are_midi_files() {
        for (bytes, _) in SONGS {
            let m = rustysynth::MidiFile::new(&mut &bytes[..]).expect("MIDI file");
            assert!(m.get_length() > 60.0);
        }
    }

    #[test]
    fn hat_tables_are_sorted() {
        for t in [KEEN, MAP4, MAP5, MAP6] {
            assert!(t.windows(2).all(|w| w[0].0 < w[1].0));
        }
    }

    #[test]
    fn hats_only_on_keen() {
        // shots, the stars of the dazed Keen, items, the score box
        for ep in 4..=6 {
            for idx in [0, 5, 42, 52, 100, 129] {
                assert!(hat_of(ep, idx).is_none(), "keen {} sprite {}", ep, idx);
            }
            assert!(hat_of(ep, 6).is_some());
        }
        // the dazed Keen of Keen 5 / the first shot sprite after it
        assert_eq!(hat_of(5, 40), hat_of(6, 39));
        assert!(hat_of(5, 43).is_none());
        assert_eq!(hat_of(5, 91), hat_of(4, 90));
    }

    #[test]
    fn snow_falls_slowly_inside_the_view() {
        for i in 0..300 {
            for t in 0..50 {
                let (x, y, ..) = flake(i, t as f32, 568, 266, 1234, 567);
                assert!((-MARGIN..=568.0 + MARGIN).contains(&x) && (-MARGIN..=266.0 + MARGIN).contains(&y));
            }
            let (a, b) = (flake(i, 10.0, 320, 200, 0, 0).1, flake(i, 11.0, 320, 200, 0, 0).1);
            assert!((b - a).rem_euclid(200.0 + 2.0 * MARGIN) < 32.0);
        }
    }

    #[test]
    fn flakes_are_round() {
        // on black: every flake's bounding box has empty corners, so no
        // full white pixel block of a square; checked on the brightness of
        // one isolated flake
        let mut s = Surface::new(MIN_SCALE);
        draw_snow(&mut s, 0, 0, 0);
        let (x, y, r, _) = (0..100)
            .map(|i| flake(i, 0.0, 320, 200, 0, 0))
            .find(|f| {
                (10.0..310.0).contains(&f.0)
                    && (10.0..190.0).contains(&f.1)
                    && (0..152).filter(|&j| {
                        let g = flake(j, 0.0, 320, 200, 0, 0);
                        (g.0 - f.0).hypot(g.1 - f.1) < 8.0
                    }).count() == 1
            })
            .unwrap();
        let k = MIN_SCALE as f32;
        let at = |dx: f32, dy: f32| s.px[((y + dy) * k) as usize * s.w + ((x + dx) * k) as usize] & 0xff;
        assert!(at(0.0, 0.0) > 100);
        for (dx, dy) in [(-r, -r), (r, -r), (-r, r), (r, r)] {
            assert_eq!(at(dx, dy), 0);
        }
    }

    #[test]
    fn map_hat_covers_the_helmet_not_the_face() {
        use crate::assets::graphics::TRANSPARENT as T;
        // helmet with a stripe, face in the lower middle
        #[rustfmt::skip]
        let pixels = vec![
            T, 14, 2, 15, 2, 14, T,
            14, 14, 2, 15, 2, 14, 14,
            14, 15, 15, 15, 15, 15, 14,
            T, 15, 15, 15, 15, 15, T,
        ];
        let hat = map_hat(&Image { width: 7, height: 4, pixels: pixels.clone() }, 0);
        let covered = |x: i32, y: i32| hat.iter().any(|p| (p.0, p.1) == (x, y));
        for (i, &c) in pixels.iter().enumerate() {
            let (x, y) = (i as i32 % 7, i as i32 / 7);
            if matches!(c, 14 | 2) {
                assert!(covered(x, y), "{} {}", x, y);
            }
        }
        assert!(covered(3, 0) && covered(3, 1));
        assert!((1..6).all(|x| !covered(x, 3)));
    }

    #[test]
    fn hat_and_snow_change_pixels() {
        let mut s = Surface::new(2);
        draw_hat(&mut s, 6, 6, None, 40, 40, false);
        assert!(s.px.contains(&0xffff5555));
        // partly off the screen
        draw_hat(&mut s, 6, 6, None, -10, -5, false);
        draw_hat(&mut s, 6, 6, None, 639, 399, true);
        let before = s.px.clone();
        draw_snow(&mut s, 700, 0, 0);
        assert!(before != s.px);
    }
}
