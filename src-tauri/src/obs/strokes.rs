//! Vector stroke rasterizer for annotation overlays.
//!
//! Renders vector strokes (retained Stroke model with points, color, width)
//! into an RGBA pixel buffer and encodes a transparent PNG that libobs's
//! `image_source` displays as a scene overlay.

use super::Stroke;
use std::io::Cursor;

fn parse_color(hex: &str) -> [u8; 4] {
    let s = hex.trim().trim_start_matches('#');
    if s.len() == 6 {
        if let (Ok(r), Ok(g), Ok(b)) = (
            u8::from_str_radix(&s[0..2], 16),
            u8::from_str_radix(&s[2..4], 16),
            u8::from_str_radix(&s[4..6], 16),
        ) {
            return [r, g, b, 255];
        }
    } else if s.len() == 8 {
        if let (Ok(r), Ok(g), Ok(b), Ok(a)) = (
            u8::from_str_radix(&s[0..2], 16),
            u8::from_str_radix(&s[2..4], 16),
            u8::from_str_radix(&s[4..6], 16),
            u8::from_str_radix(&s[6..8], 16),
        ) {
            return [r, g, b, a];
        }
    }
    [239, 68, 68, 255] // default bright red (#ef4444)
}

pub fn render_strokes_to_png(
    width: u32,
    height: u32,
    strokes: &[Stroke],
) -> Result<Vec<u8>, String> {
    let w = width.max(1) as usize;
    let h = height.max(1) as usize;
    let mut buffer = vec![0u8; w * h * 4];

    let fw = w as f64;
    let fh = h as f64;

    for stroke in strokes {
        if stroke.points.is_empty() {
            continue;
        }

        let color = parse_color(&stroke.color);
        let radius = (stroke.width * 0.5).max(1.0);

        if stroke.points.len() == 1 {
            let p = &stroke.points[0];
            let x = if p.x <= 1.0 { p.x * fw } else { p.x };
            let y = if p.y <= 1.0 { p.y * fh } else { p.y };
            draw_circle(&mut buffer, w, h, x, y, radius, color);
            continue;
        }

        if stroke.points.len() == 2 {
            let p1 = &stroke.points[0];
            let p2 = &stroke.points[1];
            let x1 = if p1.x <= 1.0 { p1.x * fw } else { p1.x };
            let y1 = if p1.y <= 1.0 { p1.y * fh } else { p1.y };
            let x2 = if p2.x <= 1.0 { p2.x * fw } else { p2.x };
            let y2 = if p2.y <= 1.0 { p2.y * fh } else { p2.y };
            draw_segment(&mut buffer, w, h, x1, y1, x2, y2, radius, color);
            continue;
        }

        // Convert normalized points to absolute pixel coordinates
        let pts: Vec<(f64, f64)> = stroke
            .points
            .iter()
            .map(|p| {
                let x = if p.x <= 1.0 { p.x * fw } else { p.x };
                let y = if p.y <= 1.0 { p.y * fh } else { p.y };
                (x, y)
            })
            .collect();

        // Smooth curve interpolation via Midpoint Quadratic Bézier Spline
        let mut prev_x = pts[0].0;
        let mut prev_y = pts[0].1;

        for i in 1..(pts.len() - 1) {
            let curr = pts[i];
            let next = pts[i + 1];
            let mid_x = (curr.0 + next.0) * 0.5;
            let mid_y = (curr.1 + next.1) * 0.5;

            let dist = ((curr.0 - prev_x).powi(2) + (curr.1 - prev_y).powi(2)).sqrt()
                + ((mid_x - curr.0).powi(2) + (mid_y - curr.1).powi(2)).sqrt();
            let steps = ((dist / 3.0).ceil() as usize).clamp(3, 25);

            for s in 1..=steps {
                let t = s as f64 / steps as f64;
                let inv = 1.0 - t;
                let bx = inv * inv * prev_x + 2.0 * inv * t * curr.0 + t * t * mid_x;
                let by = inv * inv * prev_y + 2.0 * inv * t * curr.1 + t * t * mid_y;

                draw_segment(&mut buffer, w, h, prev_x, prev_y, bx, by, radius, color);
                prev_x = bx;
                prev_y = by;
            }
        }

        // Final segment connecting to the last point
        let last = *pts.last().unwrap();
        let dist = ((last.0 - prev_x).powi(2) + (last.1 - prev_y).powi(2)).sqrt();
        let steps = ((dist / 3.0).ceil() as usize).clamp(2, 20);
        let start_x = prev_x;
        let start_y = prev_y;
        for s in 1..=steps {
            let t = s as f64 / steps as f64;
            let bx = start_x + (last.0 - start_x) * t;
            let by = start_y + (last.1 - start_y) * t;
            draw_segment(&mut buffer, w, h, prev_x, prev_y, bx, by, radius, color);
            prev_x = bx;
            prev_y = by;
        }
    }

    encode_png(width, height, &buffer)
}

/// Spotlight vignette, rendered once and moved as a scene item: the image is
/// 2x the canvas in each dimension with the clear hole at its centre, so
/// positioning the item at `cursor - canvas_size` centres the hole on the
/// cursor while the dim still covers the whole canvas at any cursor position.
///
/// A fully-clear core out to inner_radius, then a feathered fade up to
/// dim_alpha-black by outer_radius, constant beyond it.
pub fn render_spotlight_vignette_png(canvas_w: u32, canvas_h: u32) -> Result<Vec<u8>, String> {
    let w = (canvas_w.max(1) * 2) as usize;
    let h = (canvas_h.max(1) * 2) as usize;
    let mut buffer = vec![0u8; w * h * 4];
    let (cx, cy) = (w as f64 / 2.0, h as f64 / 2.0);
    for y in 0..h {
        let dy = y as f64 + 0.5 - cy;
        for x in 0..w {
            let dx = x as f64 + 0.5 - cx;
            let alpha = spotlight_alpha((dx * dx + dy * dy).sqrt(), canvas_w as f64);
            if alpha > 0.0 {
                buffer[(y * w + x) * 4 + 3] = (alpha * 255.0).round() as u8;
            }
        }
    }
    encode_png(w as u32, h as u32, &buffer)
}

fn spotlight_alpha(dist: f64, canvas_w: f64) -> f64 {
    let outer_radius = canvas_w * 0.14;
    let inner_radius = outer_radius * 0.45;
    let dim_alpha = 0.85;
    if dist <= inner_radius {
        return 0.0;
    }
    dim_alpha * ((dist - inner_radius) / (outer_radius - inner_radius)).clamp(0.0, 1.0)
}

fn draw_circle(buffer: &mut [u8], w: usize, h: usize, cx: f64, cy: f64, r: f64, color: [u8; 4]) {
    let min_x = ((cx - r - 1.0).floor() as isize).clamp(0, w as isize - 1) as usize;
    let max_x = ((cx + r + 1.0).ceil() as isize).clamp(0, w as isize - 1) as usize;
    let min_y = ((cy - r - 1.0).floor() as isize).clamp(0, h as isize - 1) as usize;
    let max_y = ((cy + r + 1.0).ceil() as isize).clamp(0, h as isize - 1) as usize;

    let feather = 1.0;

    for y in min_y..=max_y {
        let dy = y as f64 + 0.5 - cy;
        for x in min_x..=max_x {
            let dx = x as f64 + 0.5 - cx;
            let d_sq = dx * dx + dy * dy;
            let d = d_sq.sqrt();
            if d <= r + feather {
                let alpha_factor = ((r + feather - d) / feather).clamp(0.0, 1.0);
                blend_pixel(buffer, w, x, y, color, alpha_factor);
            }
        }
    }
}

fn draw_segment(
    buffer: &mut [u8],
    w: usize,
    h: usize,
    x1: f64,
    y1: f64,
    x2: f64,
    y2: f64,
    radius: f64,
    color: [u8; 4],
) {
    let min_x = ((x1.min(x2) - radius - 1.0).floor() as isize).clamp(0, w as isize - 1) as usize;
    let max_x = ((x1.max(x2) + radius + 1.0).ceil() as isize).clamp(0, w as isize - 1) as usize;
    let min_y = ((y1.min(y2) - radius - 1.0).floor() as isize).clamp(0, h as isize - 1) as usize;
    let max_y = ((y1.max(y2) + radius + 1.0).ceil() as isize).clamp(0, h as isize - 1) as usize;

    let dx = x2 - x1;
    let dy = y2 - y1;
    let len_sq = dx * dx + dy * dy;

    let feather = 1.0;

    for y in min_y..=max_y {
        let py = y as f64 + 0.5;
        for x in min_x..=max_x {
            let px = x as f64 + 0.5;

            let dist = if len_sq < 0.0001 {
                (px - x1).hypot(py - y1)
            } else {
                let t = (((px - x1) * dx + (py - y1) * dy) / len_sq).clamp(0.0, 1.0);
                let proj_x = x1 + t * dx;
                let proj_y = y1 + t * dy;
                (px - proj_x).hypot(py - proj_y)
            };

            if dist <= radius + feather {
                let alpha_factor = ((radius + feather - dist) / feather).clamp(0.0, 1.0);
                blend_pixel(buffer, w, x, y, color, alpha_factor);
            }
        }
    }
}

#[inline]
fn blend_pixel(buffer: &mut [u8], w: usize, x: usize, y: usize, color: [u8; 4], factor: f64) {
    let idx = (y * w + x) * 4;
    let src_a = (color[3] as f64 / 255.0) * factor;
    if src_a <= 0.0 {
        return;
    }

    let dst_r = buffer[idx] as f64;
    let dst_g = buffer[idx + 1] as f64;
    let dst_b = buffer[idx + 2] as f64;
    let dst_a = buffer[idx + 3] as f64 / 255.0;

    let out_a = src_a + dst_a * (1.0 - src_a);
    if out_a > 0.0 {
        let out_r = (color[0] as f64 * src_a + dst_r * dst_a * (1.0 - src_a)) / out_a;
        let out_g = (color[1] as f64 * src_a + dst_g * dst_a * (1.0 - src_a)) / out_a;
        let out_b = (color[2] as f64 * src_a + dst_b * dst_a * (1.0 - src_a)) / out_a;

        buffer[idx] = out_r.round().clamp(0.0, 255.0) as u8;
        buffer[idx + 1] = out_g.round().clamp(0.0, 255.0) as u8;
        buffer[idx + 2] = out_b.round().clamp(0.0, 255.0) as u8;
        buffer[idx + 3] = (out_a * 255.0).round().clamp(0.0, 255.0) as u8;
    }
}

fn encode_png(width: u32, height: u32, rgba_buffer: &[u8]) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    {
        let mut encoder = png::Encoder::new(Cursor::new(&mut bytes), width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.set_compression(png::Compression::Fast);
        let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
        writer.write_image_data(rgba_buffer).map_err(|e| e.to_string())?;
    }
    Ok(bytes)
}

pub fn create_blank_png(width: u32, height: u32) -> Vec<u8> {
    let buffer = vec![0u8; (width * height * 4) as usize];
    encode_png(width, height, &buffer).unwrap_or_default()
}

#[allow(dead_code)]
pub fn generate_circle_mask_png(size: u32) -> Vec<u8> {
    generate_camera_circle_mask_png(size, size)
}

/// Generates a camera circle alpha mask with width `w` and height `h`.
/// A circular aperture is centered in the frame with diameter = min(w, h) - 4px.
/// When stretched onto a camera source with the same aspect ratio (e.g. 16:9),
/// horizontal and vertical scale factors are identical, guaranteeing a 100% true circle (never an oval).
pub fn generate_camera_circle_mask_png(width: u32, height: u32) -> Vec<u8> {
    let w = width.max(16) as usize;
    let h = height.max(16) as usize;
    let mut buffer = vec![0u8; w * h * 4];
    let cx = (w as f64) * 0.5;
    let cy = (h as f64) * 0.5;
    let radius = ((h.min(w) as f64) * 0.5) - 2.0;
    let feather = 1.5;

    let min_x = ((cx - radius - feather).floor() as isize).clamp(0, w as isize - 1) as usize;
    let max_x = ((cx + radius + feather).ceil() as isize).clamp(0, w as isize - 1) as usize;
    let min_y = ((cy - radius - feather).floor() as isize).clamp(0, h as isize - 1) as usize;
    let max_y = ((cy + radius + feather).ceil() as isize).clamp(0, h as isize - 1) as usize;

    for y in min_y..=max_y {
        let dy = (y as f64 + 0.5) - cy;
        for x in min_x..=max_x {
            let dx = (x as f64 + 0.5) - cx;
            let dist = (dx * dx + dy * dy).sqrt();
            let idx = (y * w + x) * 4;

            if dist <= radius - feather {
                buffer[idx] = 255;
                buffer[idx + 1] = 255;
                buffer[idx + 2] = 255;
                buffer[idx + 3] = 255;
            } else if dist < radius + feather {
                let factor = ((radius + feather - dist) / (2.0 * feather)).clamp(0.0, 1.0);
                let alpha = (factor * 255.0).round() as u8;
                buffer[idx] = 255;
                buffer[idx + 1] = 255;
                buffer[idx + 2] = 255;
                buffer[idx + 3] = alpha;
            }
        }
    }

    encode_png(w as u32, h as u32, &buffer).unwrap_or_default()
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spotlight_alpha_has_clear_core_feather_and_constant_dim() {
        assert_eq!(spotlight_alpha(0.0, 1000.0), 0.0);
        let mid = spotlight_alpha(100.0, 1000.0);
        assert!(mid > 0.0 && mid < 0.85);
        assert!((spotlight_alpha(500.0, 1000.0) - 0.85).abs() < 1e-9);
    }

    #[test]
    fn vignette_is_double_canvas_with_clear_centre() {
        let png = render_spotlight_vignette_png(64, 36).unwrap();
        let decoder = png::Decoder::new(Cursor::new(&png));
        let mut reader = decoder.read_info().unwrap();
        let mut buf = vec![0u8; reader.output_buffer_size()];
        let info = reader.next_frame(&mut buf).unwrap();
        assert_eq!((info.width, info.height), (128, 72));
        let centre = (36 * 128 + 64) * 4 + 3;
        assert_eq!(buf[centre], 0);
        assert!(buf[3] > 200);
    }
}
