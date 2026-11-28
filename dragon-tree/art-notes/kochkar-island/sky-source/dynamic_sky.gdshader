shader_type sky;
// Dynamic procedural 3D sky adapted from SkyDome (cortiz2894/stylized-components, MIT)
// and Biplanes procedural sky-shader: multi-stop palettes, seamless Perlin-Worley FBM
// drifting clouds with Biplanes "one-light" shading & backlit rim, twinkling stars,
// cosmic nebulae, moon with lunar maria, sunset rays & storm cloud flashes.

uniform sampler2D cloud_noise : repeat_enable, filter_linear;

uniform vec3 sky_zenith  : source_color = vec3(0.11, 0.30, 0.56);
uniform vec3 sky_upper   : source_color = vec3(0.28, 0.48, 0.68);
uniform vec3 sky_mid     : source_color = vec3(0.52, 0.67, 0.78);
uniform vec3 sky_lower   : source_color = vec3(0.73, 0.80, 0.85);
uniform vec3 sky_horizon : source_color = vec3(0.84, 0.88, 0.90);

uniform vec3 sun_dir = vec3(-0.75, 0.42, -0.50);
uniform vec3 sun_disc_col : source_color = vec3(1.0, 0.97, 0.88);
uniform vec3 sun_glow_col : source_color = vec3(1.0, 0.86, 0.62);
uniform float sun_alpha : hint_range(0.0, 1.0) = 0.85;
uniform float sun_rays_strength : hint_range(0.0, 1.0) = 0.15;

uniform vec3 moon_dir = vec3(-0.78, 0.38, 0.48);
uniform float moon_alpha : hint_range(0.0, 1.0) = 0.0;
uniform float moon_scale : hint_range(0.7, 2.0) = 1.25;
uniform float moon_phase : hint_range(0.0, 1.0) = 0.84;

uniform float stars_strength : hint_range(0.0, 1.0) = 0.0;
uniform float nebula_strength : hint_range(0.0, 1.0) = 0.0;
uniform vec3 nebula_col_a : source_color = vec3(0.42, 0.28, 0.78);
uniform vec3 nebula_col_b : source_color = vec3(0.18, 0.55, 0.70);

uniform float cloud_cover : hint_range(0.0, 1.0) = 0.46;
uniform vec3 cloud_lit_col : source_color = vec3(0.99, 0.98, 0.95);
uniform vec3 cloud_shadow_col : source_color = vec3(0.46, 0.56, 0.68);
uniform vec3 cloud_rim_col : source_color = vec3(1.0, 0.92, 0.76);
uniform vec2 cloud_drift = vec2(0.0, 0.0);
uniform float cloud_morph = 0.0;

uniform float lightning_flash : hint_range(0.0, 1.0) = 0.0;
uniform vec3 lightning_dir = vec3(-0.92, 0.16, -0.35);

// Preserved late-signal story alarm tint
uniform vec4 haze : source_color = vec4(0.72, 0.39, 0.32, 1.0);
uniform float alarm : hint_range(0.0, 1.0) = 0.0;

vec2 hash22(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.xx + p3.yz) * p3.zy);
}

// Seamless multi-octave volumetric cumulus density sampled from hardware-filtered Perlin-Worley texture
float sample_cumulus(vec2 uv, float morph) {
	vec2 w = (textureLod(cloud_noise, uv * 0.45 + vec2(morph * 0.012, -morph * 0.008), 0.0).rg - 0.5) * 0.18;
	vec4 n1 = textureLod(cloud_noise, uv + w + vec2(morph * 0.006, 0.0), 0.0);
	vec4 n2 = textureLod(cloud_noise, (uv + w) * 2.15 + vec2(-morph * 0.011, morph * 0.009) + vec2(0.37, 0.61), 0.0);
	vec4 n3 = textureLod(cloud_noise, (uv + w) * 4.40 + vec2(morph * 0.017, 0.19), 0.0);
	// Combine broad billow (R), mid cauliflower puffs (G) and wispy edges (B)
	return n1.r * 0.54 + n2.g * 0.30 + n3.b * 0.16;
}

vec3 sample_sky_gradient(float y) {
	float t = clamp(y, 0.0, 1.0);
	float h = 1.0 - pow(1.0 - t, 1.40);
	vec3 c = mix(sky_horizon, sky_lower, smoothstep(0.00, 0.14, h));
	c = mix(c, sky_mid,    smoothstep(0.14, 0.38, h));
	c = mix(c, sky_upper,  smoothstep(0.38, 0.70, h));
	c = mix(c, sky_zenith, smoothstep(0.70, 1.00, h));
	return c;
}

vec3 add_stars_and_nebula(vec3 col, vec3 dir) {
	if (stars_strength <= 0.001 && nebula_strength <= 0.001) return col;
	float hor_fade = smoothstep(0.04, 0.24, dir.y);
	if (hor_fade <= 0.001) return col;

	// Use -dir.x so the atan branch cut is behind the room (+X), NEVER in the west window!
	vec2 sph = vec2(atan(dir.z, -dir.x) / TAU + 0.5, asin(clamp(dir.y, -1.0, 1.0)) / PI + 0.5);

	// Soft cosmic nebulae (Biplanes night look)
	if (nebula_strength > 0.001) {
		float n1 = textureLod(cloud_noise, sph * vec2(2.2, 1.5) + vec2(cloud_morph * 0.004, 0.12), 0.0).a;
		float n2 = textureLod(cloud_noise, sph * vec2(3.4, 2.2) + vec2(-cloud_morph * 0.003, 0.58), 0.0).r;
		float m1 = smoothstep(0.45, 0.85, n1) * smoothstep(0.10, 0.55, dir.y);
		float m2 = smoothstep(0.48, 0.88, n2) * smoothstep(0.08, 0.48, dir.y);
		col += (nebula_col_a * m1 * 0.36 + nebula_col_b * m2 * 0.28) * nebula_strength * hor_fade;
	}

	// Crisp two-tier twinkling stars (SkyDome / Biplanes cell hash!)
	if (stars_strength > 0.001) {
		vec2 g1 = sph * vec2(280.0, 140.0);
		vec2 id1 = floor(g1);
		vec2 f1 = fract(g1) - 0.5;
		vec2 h1 = hash22(id1 + 19.7);
		if (h1.x > 0.62) {
			vec2 off = (h1 - 0.5) * 0.62;
			float d = length(f1 - off);
			float r = 0.035 + 0.075 * fract(h1.y * 17.3);
			float tw = 0.52 + 0.48 * sin(TIME * (1.6 + 2.8 * h1.y) + h1.x * 62.8);
			float star = (1.0 - smoothstep(r * 0.25, r, d)) * tw * (0.45 + 0.55 * h1.y);
			vec3 tint = mix(vec3(0.84, 0.90, 1.0), vec3(1.0, 0.92, 0.78), fract(h1.x * 31.1));
			col += tint * star * 1.25 * stars_strength * hor_fade;
		}
		vec2 g2 = sph * vec2(96.0, 48.0);
		vec2 id2 = floor(g2);
		vec2 f2 = fract(g2) - 0.5;
		vec2 h2 = hash22(id2 + 83.1);
		if (h2.x > 0.83) {
			vec2 off = (h2 - 0.5) * 0.58;
			float d = length(f2 - off);
			float tw = 0.72 + 0.28 * sin(TIME * (1.2 + 1.8 * h2.y) + h2.x * 41.0);
			float core = 1.0 - smoothstep(0.012, 0.080, d);
			float halo = exp(-d * 19.0) * 0.35;
			vec3 tint = mix(vec3(0.86, 0.94, 1.0), vec3(1.0, 0.88, 0.72), fract(h2.y * 23.7));
			col += tint * (core + halo) * tw * 1.50 * stars_strength * hor_fade;
		}
	}
	return col;
}

vec3 add_sun(vec3 col, vec3 dir, float cloud_block) {
	if (sun_alpha <= 0.001) return col;
	vec3 L = normalize(sun_dir);
	float mu = max(dot(dir, L), 0.0);
	float wide_glow = pow(mu, 5.5) * 0.42 + pow(mu, 38.0) * 0.55;
	col += sun_glow_col * wide_glow * sun_alpha * (1.0 - 0.65 * cloud_block);

	// Soft golden/pink horizon sun-rays at sunrise & sunset (Biplanes addSunRays)
	if (sun_rays_strength > 0.005) {
		vec3 up_ref = abs(L.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
		vec3 right = normalize(cross(L, up_ref));
		vec3 up_l = cross(right, L);
		vec2 rel = vec2(dot(dir, right), dot(dir, up_l));
		float ang = atan(rel.y, rel.x) / TAU + 0.5;
		float ray_n = textureLod(cloud_noise, vec2(ang * 3.0 + TIME * 0.006, 0.31), 0.0).r * 0.65
		            + textureLod(cloud_noise, vec2(ang * 6.0 - TIME * 0.004, 0.77), 0.0).g * 0.35;
		float wedge = smoothstep(0.44, 0.82, ray_n);
		float up_mask = smoothstep(-0.04, 0.25, dir.y);
		float radial = pow(mu, 3.0) * (1.0 - smoothstep(0.992, 0.999, mu));
		col += sun_glow_col * wedge * radial * up_mask * sun_rays_strength * 0.48 * (1.0 - 0.55 * cloud_block);
	}

	float disc_r = 0.024;
	float ang_d = acos(clamp(dot(dir, L), -1.0, 1.0));
	float disc = 1.0 - smoothstep(disc_r * 0.70, disc_r * 1.15, ang_d);
	col = mix(col, sun_disc_col * 1.40, disc * sun_alpha * (1.0 - 0.85 * cloud_block));
	return col;
}

vec3 add_moon(vec3 col, vec3 dir, float cloud_block) {
	if (moon_alpha <= 0.001) return col;
	vec3 L = normalize(moon_dir);
	float mu = max(dot(dir, L), 0.0);
	float corona = pow(mu, 14.0) * 0.24 + pow(mu, 90.0) * 0.42;
	col += vec3(0.86, 0.92, 1.0) * corona * moon_alpha * (1.0 - 0.55 * cloud_block);

	vec3 right = normalize(cross(L, vec3(0.0, 1.0, 0.0)));
	vec3 up_l = cross(right, L);
	float rad = 0.032 * moon_scale;
	vec2 uv = vec2(dot(dir, right), dot(dir, up_l)) / rad;
	float d = length(uv);
	if (d < 1.12 && dot(dir, L) > 0.0) {
		float mask = 1.0 - smoothstep(0.92, 1.04, d);
		float term = (1.0 - 2.0 * moon_phase) * sqrt(max(1.0 - uv.y * uv.y, 0.0));
		float lit = smoothstep(term - 0.08, term + 0.08, uv.x);
		float maria = smoothstep(0.38, 0.72, textureLod(cloud_noise, uv * 0.55 + vec2(0.42, 0.31), 0.0).r);
		vec3 ivory = mix(vec3(0.96, 0.95, 0.89), vec3(0.66, 0.69, 0.73), maria * 0.52);
		float rim = smoothstep(0.75, 0.98, d) * 0.20;
		float vis = mask * lit * moon_alpha * (1.0 - 0.82 * cloud_block);
		col = mix(col, ivory + vec3(0.95, 0.98, 1.0) * rim, vis);
	}
	return col;
}

void sky() {
	vec3 dir = normalize(EYEDIR);
	float y = dir.y;

	// 1. Multi-stop base sky gradient
	vec3 col = sample_sky_gradient(max(y, 0.0));
	if (y < 0.0) {
		col = mix(sky_horizon, sky_horizon * 0.72, smoothstep(0.0, -0.25, y));
	}

	// 2. Drifting multi-layer volumetric-look clouds projected onto curved sky dome!
	float cloud_alpha = 0.0;
	float cloud_density_raw = 0.0;
	float cirrus_alpha = 0.0;
	// Smooth curved dome projection: avoids horizon compression artifacts
	vec2 dome_uv = dir.xz / (max(y, 0.0) + 0.24);
	float horizon_fade = smoothstep(0.015, 0.16, y);

	if (y > 0.005 && cloud_cover > 0.01) {
		vec2 p_cum = dome_uv * 0.28 + cloud_drift;
		float n_cum = sample_cumulus(p_cum, cloud_morph);
		// Threshold controls how much sky is covered (0.20 = scattered sunny puffs, 0.94 = full storm overcast)
		float th = mix(0.70, 0.26, cloud_cover) + 0.05 * smoothstep(0.55, 0.95, y);
		float edge_soft = mix(0.11, 0.18, cloud_cover);
		cloud_density_raw = n_cum;
		cloud_alpha = smoothstep(th - edge_soft, th + edge_soft, n_cum) * horizon_fade;

		// High wispy cirrus veil drifting slower above the cumulus deck
		vec2 p_cir = dome_uv * vec2(0.42, 0.18) + cloud_drift * 0.42 + vec2(0.31, 0.74);
		float n_cir = textureLod(cloud_noise, p_cir, 0.0).g * 0.6 + textureLod(cloud_noise, p_cir * 2.2, 0.0).b * 0.4;
		cirrus_alpha = smoothstep(0.52, 0.80, n_cir) * 0.36 * smoothstep(0.06, 0.34, y) * (0.45 + 0.55 * cloud_cover);
	}

	float total_cloud_block = clamp(cloud_alpha * 0.92 + cirrus_alpha * 0.40, 0.0, 1.0);

	// 3. Stars & nebulae masked cleanly by passing clouds
	vec3 star_col = add_stars_and_nebula(col, dir);
	col = mix(star_col, col, total_cloud_block * 0.90);

	// 4. Sun & Moon behind clouds
	col = add_sun(col, dir, total_cloud_block);
	col = add_moon(col, dir, total_cloud_block);

	// 5. High wispy cirrus layer
	if (cirrus_alpha > 0.001) {
		vec3 cir_col = mix(cloud_shadow_col, cloud_lit_col, 0.78);
		col = mix(col, cir_col, cirrus_alpha * 0.62);
	}

	// 6. Main drifting cumulus layer with Biplanes "One-Light" shading + SkyDome backlit silver/rose rim!
	if (cloud_alpha > 0.001) {
		vec3 active_lum = sun_alpha >= moon_alpha ? normalize(sun_dir) : normalize(moon_dir);
		float lum_str = max(sun_alpha, moon_alpha * 0.75);
		float mu_l = max(dot(dir, active_lum), 0.0);

		vec2 sun_step = active_lum.xz * 0.032;
		float n_toward_sun = sample_cumulus(dome_uv * 0.28 + cloud_drift + sun_step, cloud_morph);
		// Volumetric top-lighting & deep shaded cloud bellies!
		float self_lit = clamp(0.48 + (cloud_density_raw - n_toward_sun) * 3.6 + 0.24 * y, 0.0, 1.0);
		self_lit *= mix(1.0, 0.55, smoothstep(0.58, 0.95, cloud_cover));

		vec3 c_col = mix(cloud_shadow_col, cloud_lit_col, self_lit);
		// SkyDome signature glowing rim on cloud edges facing the sun or moon
		float rim_mask = 4.0 * cloud_alpha * (1.0 - cloud_alpha);
		float sun_cone = pow(mu_l, 3.5);
		c_col += cloud_rim_col * rim_mask * (0.24 + 0.92 * sun_cone) * lum_str;

		// Storm heat-lightning illuminating cloud bellies from inside
		if (lightning_flash > 0.005) {
			float l_cone = pow(max(dot(dir, normalize(lightning_dir)), 0.0), 9.0);
			c_col += vec3(0.78, 0.84, 1.0) * lightning_flash * l_cone * (0.45 + 0.75 * cloud_alpha) * 1.9;
		}

		// Soft aerial perspective into horizon color
		float air_mix = (1.0 - smoothstep(0.02, 0.28, y)) * 0.55;
		c_col = mix(c_col, sky_horizon, air_mix);

		col = mix(col, c_col, cloud_alpha * mix(0.86, 0.97, cloud_cover));
	}

	// 7. Story late-signal alarm haze override
	if (alarm > 0.001) {
		float val = dot(col, vec3(0.2126, 0.7152, 0.0722));
		col = mix(col, haze.rgb * (0.42 + 1.46 * val), alarm);
	}

	COLOR = col;
}
