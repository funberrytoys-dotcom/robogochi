extends Node3D
## Dynamic SkyDome/Biplanes procedural sky, time-of-day cycle, drifting FBM clouds,
## live rain streaks, window wetness, wind-swaying trees, and synchronized indoor/outdoor lighting.

const DYNAMIC_SKY_SHADER := preload("res://nestor/lab/sky/dynamic_sky.gdshader")

enum Weather { CLEAR, PARTLY, WINDY, RAIN, STORM }

const WEATHER_NAMES := ["Ясно · солнце", "Переменная облачность", "Порывистый ветер", "Дождь", "Гроза с зарницами"]
const TIME_PRESETS := [
	{"hour": 5.6,  "label": "Розовый рассвет"},
	{"hour": 10.6, "label": "Свежее утро"},
	{"hour": 13.8, "label": "Солнечный день"},
	{"hour": 18.7, "label": "Розовый закат"},
	{"hour": 20.5, "label": "Фиолетовые сумерки"},
	{"hour": 23.4, "label": "Звёздная лунная ночь"},
]

# Keyframes derived directly from Sergei's approved Biplanes TIMES_OF_DAY palettes (arena-locations.ts)
const SKY_KEYS := [
	# 0: Deep Starry/Moonlit Night (00:00)
	{
		"h": 0.0,
		"zenith": Color("#020c1c"), "upper": Color("#06182f"), "mid": Color("#0d2440"),
		"lower": Color("#163252"), "horizon": Color("#1e3d5e"),
		"sun_disc": Color("#fff2d2"), "sun_glow": Color("#ffdf9c"),
		"cloud_lit": Color("#dce6f2"), "cloud_shd": Color("#13233d"), "cloud_rim": Color("#c8dcff"),
		"sun_col": Color("#84a4d6"), "sun_e": 0.24, "win_col": Color("#6d8cb8"), "win_e": 0.36,
		"fog_col": Color("#162a44"), "amb_col": Color("#6c829e"), "amb_e": 0.22,
		"facade_col": Color("#6e88b0"), "facade_e": 0.65,
		"stars": 1.0, "nebula": 0.85, "moon": 1.0, "sun_a": 0.0, "rays": 0.0, "night_lamps": 1.0,
	},
	# 1: Pre-dawn indigo (04:00)
	{
		"h": 4.0,
		"zenith": Color("#0b1236"), "upper": Color("#1c1c56"), "mid": Color("#352874"),
		"lower": Color("#5d3886"), "horizon": Color("#8b528c"),
		"sun_disc": Color("#ffe8cc"), "sun_glow": Color("#e88ab4"),
		"cloud_lit": Color("#e8c8de"), "cloud_shd": Color("#2a224d"), "cloud_rim": Color("#ff9ec4"),
		"sun_col": Color("#c486b0"), "sun_e": 0.28, "win_col": Color("#b28ab4"), "win_e": 0.45,
		"fog_col": Color("#46325c"), "amb_col": Color("#84789c"), "amb_e": 0.24,
		"facade_col": Color("#947ca8"), "facade_e": 0.90,
		"stars": 0.65, "nebula": 0.40, "moon": 0.55, "sun_a": 0.0, "rays": 0.0, "night_lamps": 0.85,
	},
	# 2: Rose Dawn (05:60 — Biplanes 'dawn' palette: violet zenith -> rose -> warm peach horizon!)
	{
		"h": 5.6,
		"zenith": Color("#231f7c"), "upper": Color("#4a38ae"), "mid": Color("#9d59c4"),
		"lower": Color("#e388ba"), "horizon": Color("#ffd0a6"),
		"sun_disc": Color("#fff2dc"), "sun_glow": Color("#ffa0be"),
		"cloud_lit": Color("#fff0e8"), "cloud_shd": Color("#6e467c"), "cloud_rim": Color("#ffb6c8"),
		"sun_col": Color("#ffba9c"), "sun_e": 0.72, "win_col": Color("#ffc6b2"), "win_e": 0.92,
		"fog_col": Color("#d89bb0"), "amb_col": Color("#c8a6b6"), "amb_e": 0.29,
		"facade_col": Color("#f0c0c4"), "facade_e": 1.65,
		"stars": 0.18, "nebula": 0.0, "moon": 0.0, "sun_a": 0.85, "rays": 0.78, "night_lamps": 0.35,
	},
	# 3: Crisp Soviet Morning (09:50 — Biplanes 'morning')
	{
		"h": 9.5,
		"zenith": Color("#285c92"), "upper": Color("#4f80b0"), "mid": Color("#7fa4c4"),
		"lower": Color("#b2c8d8"), "horizon": Color("#d4dfe6"),
		"sun_disc": Color("#fffaf0"), "sun_glow": Color("#ffe4b4"),
		"cloud_lit": Color("#fffcf6"), "cloud_shd": Color("#6a84a2"), "cloud_rim": Color("#fff2d8"),
		"sun_col": Color("#ffe5bc"), "sun_e": 1.05, "win_col": Color("#e4f0fa"), "win_e": 1.24,
		"fog_col": Color("#c6d6e2"), "amb_col": Color("#b9c8cf"), "amb_e": 0.31,
		"facade_col": Color("#dce8f2"), "facade_e": 2.40,
		"stars": 0.0, "nebula": 0.0, "moon": 0.0, "sun_a": 1.0, "rays": 0.14, "night_lamps": 0.0,
	},
	# 4: Bright Summer Noon (13:50 — Biplanes 'noon')
	{
		"h": 13.5,
		"zenith": Color("#0c4c8e"), "upper": Color("#306ca8"), "mid": Color("#5d8bb2"),
		"lower": Color("#94b5cc"), "horizon": Color("#bed2de"),
		"sun_disc": Color("#ffffff"), "sun_glow": Color("#fff0cc"),
		"cloud_lit": Color("#fffdf8"), "cloud_shd": Color("#5e7c9e"), "cloud_rim": Color("#fff8e6"),
		"sun_col": Color("#fff1d6"), "sun_e": 1.18, "win_col": Color("#edf5fc"), "win_e": 1.32,
		"fog_col": Color("#c4d8e6"), "amb_col": Color("#c0d0d8"), "amb_e": 0.33,
		"facade_col": Color("#e4eef6"), "facade_e": 2.55,
		"stars": 0.0, "nebula": 0.0, "moon": 0.0, "sun_a": 1.0, "rays": 0.05, "night_lamps": 0.0,
	},
	# 5: Warm Late Afternoon (16:80 — Biplanes 'afternoon')
	{
		"h": 16.8,
		"zenith": Color("#1d5894"), "upper": Color("#4d7ca8"), "mid": Color("#7d9dc0"),
		"lower": Color("#c4b8b2"), "horizon": Color("#e4cfba"),
		"sun_disc": Color("#fff4d8"), "sun_glow": Color("#ffd494"),
		"cloud_lit": Color("#fff6e4"), "cloud_shd": Color("#6d7b96"), "cloud_rim": Color("#ffda9c"),
		"sun_col": Color("#ffd49c"), "sun_e": 1.02, "win_col": Color("#ffe2be"), "win_e": 1.18,
		"fog_col": Color("#d4c6ba"), "amb_col": Color("#c8beb4"), "amb_e": 0.31,
		"facade_col": Color("#f0dec8"), "facade_e": 2.20,
		"stars": 0.0, "nebula": 0.0, "moon": 0.0, "sun_a": 1.0, "rays": 0.30, "night_lamps": 0.05,
	},
	# 6: Rose & Fiery Sunset (18:70 — Biplanes 'fiery_sunset' + 'sunset' blend!)
	{
		"h": 18.7,
		"zenith": Color("#3a1b6e"), "upper": Color("#7c2c86"), "mid": Color("#c44272"),
		"lower": Color("#f0785a"), "horizon": Color("#ffbe78"),
		"sun_disc": Color("#fff0c4"), "sun_glow": Color("#ff7c52"),
		"cloud_lit": Color("#ffe6d0"), "cloud_shd": Color("#683258"), "cloud_rim": Color("#ff9c78"),
		"sun_col": Color("#ff9866"), "sun_e": 0.80, "win_col": Color("#ffb682"), "win_e": 1.05,
		"fog_col": Color("#d68e7c"), "amb_col": Color("#c89e98"), "amb_e": 0.28,
		"facade_col": Color("#f2b494"), "facade_e": 1.85,
		"stars": 0.14, "nebula": 0.0, "moon": 0.0, "sun_a": 0.92, "rays": 0.90, "night_lamps": 0.55,
	},
	# 7: Violet Twilight (20:50 — Biplanes 'twilight')
	{
		"h": 20.5,
		"zenith": Color("#160e32"), "upper": Color("#321f58"), "mid": Color("#5c3676"),
		"lower": Color("#945a8c"), "horizon": Color("#b87c9a"),
		"sun_disc": Color("#f4eeff"), "sun_glow": Color("#c48cff"),
		"cloud_lit": Color("#e4d4f0"), "cloud_shd": Color("#2c1d48"), "cloud_rim": Color("#d49ce8"),
		"sun_col": Color("#9a80c4"), "sun_e": 0.34, "win_col": Color("#a286b8"), "win_e": 0.54,
		"fog_col": Color("#563e68"), "amb_col": Color("#8a7ea0"), "amb_e": 0.25,
		"facade_col": Color("#9a82b4"), "facade_e": 1.05,
		"stars": 0.62, "nebula": 0.45, "moon": 0.65, "sun_a": 0.05, "rays": 0.10, "night_lamps": 0.92,
	},
	# 8: Wrap back to Starry Night (24:00)
	{
		"h": 24.0,
		"zenith": Color("#020c1c"), "upper": Color("#06182f"), "mid": Color("#0d2440"),
		"lower": Color("#163252"), "horizon": Color("#1e3d5e"),
		"sun_disc": Color("#fff2d2"), "sun_glow": Color("#ffdf9c"),
		"cloud_lit": Color("#dce6f2"), "cloud_shd": Color("#13233d"), "cloud_rim": Color("#c8dcff"),
		"sun_col": Color("#84a4d6"), "sun_e": 0.24, "win_col": Color("#6d8cb8"), "win_e": 0.36,
		"fog_col": Color("#162a44"), "amb_col": Color("#6c829e"), "amb_e": 0.22,
		"facade_col": Color("#6e88b0"), "facade_e": 0.65,
		"stars": 1.0, "nebula": 0.85, "moon": 1.0, "sun_a": 0.0, "rays": 0.0, "night_lamps": 1.0,
	},
]

const WEATHER_TARGETS := {
	Weather.CLEAR:  {"cloud": 0.22, "rain": 0.00, "wind": 0.28, "dim": 0.00, "fog_add": 0.0000, "storm": 0.0},
	Weather.PARTLY: {"cloud": 0.46, "rain": 0.00, "wind": 0.55, "dim": 0.10, "fog_add": 0.0006, "storm": 0.0},
	Weather.WINDY:  {"cloud": 0.64, "rain": 0.06, "wind": 1.55, "dim": 0.20, "fog_add": 0.0014, "storm": 0.0},
	Weather.RAIN:   {"cloud": 0.85, "rain": 0.84, "wind": 1.00, "dim": 0.42, "fog_add": 0.0038, "storm": 0.15},
	Weather.STORM:  {"cloud": 0.94, "rain": 1.00, "wind": 1.80, "dim": 0.56, "fog_add": 0.0055, "storm": 1.0},
}

var room
var env: Environment
var sky_mat: ShaderMaterial
var sun_light: DirectionalLight3D
var win_key_light: SpotLight3D
var facade_fill: OmniLight3D
var street_node: Node3D
var lantern_mat: StandardMaterial3D
var window_glass_mats: Array[ShaderMaterial] = []
var sway_trees: Array[Dictionary] = []
var rain_particles: CPUParticles3D
var rain_mat: StandardMaterial3D

# Live simulation state
var hour: float = 10.6
var time_auto: bool = true
var time_speed_hours_per_sec: float = 0.0032  # ~12 min real time = 2.3 hours; gentle living sky!
var time_manual_idx: int = -1

var weather_idx: int = Weather.PARTLY
var weather_auto: bool = true
var weather_timer: float = 52.0
var weather_manual_idx: int = -1

var cur_cloud: float = 0.46
var cur_rain: float = 0.0
var cur_wind: float = 0.55
var cur_dim: float = 0.10
var cur_fog_add: float = 0.0006
var cur_storm: float = 0.0
var glass_wetness: float = 0.0

var cloud_drift := Vector2.ZERO
var elapsed: float = 0.0
var lightning_flash: float = 0.0
var lightning_cooldown: float = 4.5
var base_stage: int = 0
var alarm_level: float = 0.0
var alarm_haze := Color("#c17b69")


func setup(lab, stage: int, p_sun: DirectionalLight3D, p_win_key: SpotLight3D) -> void:
	room = lab
	base_stage = stage
	sun_light = p_sun
	win_key_light = p_win_key
	env = room.get_world_3d().environment
	street_node = room.get_node_or_null("InstituteStreet")

	# Bind the procedural SkyDome/Biplanes shader + seamless Perlin-Worley cloud noise texture!
	sky_mat = ShaderMaterial.new()
	sky_mat.shader = DYNAMIC_SKY_SHADER
	sky_mat.set_shader_parameter("cloud_noise", _build_cloud_noise_tex())
	if room.session.late_signal:
		alarm_level = 0.90
		alarm_haze = Color("#c14b3a") if "WW1Somme" in room.session.street_records else Color("#c17b69")
	sky_mat.set_shader_parameter("alarm", alarm_level)
	sky_mat.set_shader_parameter("haze", alarm_haze)
	if env.sky == null:
		env.sky = Sky.new()
	env.sky.process_mode = Sky.PROCESS_MODE_REALTIME
	env.sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY

	# Stage-appropriate initial look (preserves crisp morning for Stage 0, sunset for Stage 1, dusk rain for Stage 2!)
	if stage == 0:
		hour = 10.6
		weather_idx = Weather.PARTLY
		glass_wetness = 0.35
	elif stage == 1:
		hour = 18.65
		weather_idx = Weather.PARTLY
		glass_wetness = 0.25
	else:
		hour = 20.3
		weather_idx = Weather.RAIN
		glass_wetness = 0.85

	var wt: Dictionary = WEATHER_TARGETS[weather_idx]
	cur_cloud = wt.cloud
	cur_rain = wt.rain
	cur_wind = wt.wind
	cur_dim = wt.dim
	cur_fog_add = wt.fog_add
	cur_storm = wt.storm

	# Discover references from InstituteStreet & lab_joinery without modifying their private internals
	if street_node:
		facade_fill = street_node.get("facade_fill_light")
		lantern_mat = street_node.get("courtyard_lantern_mat")
		_collect_sway_trees()
	_collect_window_glass()
	_build_rain_system()
	_apply_frame(0.0)


func _collect_sway_trees() -> void:
	sway_trees.clear()
	if not street_node:
		return
	for ch in street_node.get_children():
		if ch is Node3D and (ch.name.begins_with("CommonTree") or ch.name.begins_with("Pine") or ch.name.begins_with("WinterTree") or ch.name.begins_with("Bush")):
			sway_trees.append({
				"node": ch,
				"base_rot": ch.rotation,
				"phase": fmod(absf(ch.position.x * 1.7 + ch.position.z * 2.3), TAU),
				"amp": 0.022 if ch.name.begins_with("Bush") else 0.032,
			})


func _collect_window_glass() -> void:
	window_glass_mats.clear()
	if not room or not room.joinery:
		return
	var seen := {}
	for m: MeshInstance3D in room.joinery.find_children("*", "MeshInstance3D", true, false):
		var mat := m.material_override
		if mat is ShaderMaterial and mat.shader and mat.shader.resource_path.ends_with("window.gdshader"):
			if not seen.has(mat):
				seen[mat] = true
				window_glass_mats.append(mat)


func _build_cloud_noise_tex() -> ImageTexture:
	## 256x256 truly seamless 4-channel Perlin/Worley cumulus & nebula noise tile (Biplanes sky-noise approach).
	const S := 256
	var n_billow := FastNoiseLite.new()
	n_billow.seed = 1983
	n_billow.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	n_billow.fractal_type = FastNoiseLite.FRACTAL_FBM
	n_billow.fractal_octaves = 4
	n_billow.frequency = 0.018

	var n_puff := FastNoiseLite.new()
	n_puff.seed = 1812
	n_puff.noise_type = FastNoiseLite.TYPE_CELLULAR
	n_puff.cellular_return_type = FastNoiseLite.RETURN_DISTANCE
	n_puff.frequency = 0.032

	var n_wisp := FastNoiseLite.new()
	n_wisp.seed = 707
	n_wisp.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	n_wisp.fractal_type = FastNoiseLite.FRACTAL_FBM
	n_wisp.fractal_octaves = 3
	n_wisp.frequency = 0.042

	var img_r := n_billow.get_seamless_image(S, S, false, false)
	var img_g := n_puff.get_seamless_image(S, S, false, false)
	var img_b := n_wisp.get_seamless_image(S, S, false, false)
	var out := Image.create(S, S, false, Image.FORMAT_RGBA8)
	for y in S:
		for x in S:
			var r_v: float = img_r.get_pixel(x, y).r
			var worley_inv: float = 1.0 - img_g.get_pixel(x, y).r
			var g_v: float = clampf(lerpf(r_v, worley_inv, 0.55), 0.0, 1.0)
			var b_v: float = img_b.get_pixel(x, y).r
			var a_v: float = clampf(r_v * 0.65 + b_v * 0.35, 0.0, 1.0)
			out.set_pixel(x, y, Color(r_v, g_v, b_v, a_v))
	out.generate_mipmaps()
	return ImageTexture.create_from_image(out)


func _build_rain_system() -> void:
	rain_particles = CPUParticles3D.new()
	rain_particles.name = "CourtyardRain"
	rain_particles.position = Vector3(-9.2, 6.8, -0.5)
	rain_particles.layers = 4
	rain_particles.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	rain_particles.amount = 460
	rain_particles.lifetime = 0.88
	rain_particles.preprocess = 0.6
	rain_particles.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	rain_particles.emission_box_extents = Vector3(5.8, 0.4, 9.5)
	rain_particles.direction = Vector3(0.0, -1.0, 0.25)
	rain_particles.spread = 3.0
	rain_particles.gravity = Vector3(0.0, -14.5, 0.0)
	rain_particles.initial_velocity_min = 9.5
	rain_particles.initial_velocity_max = 13.0
	rain_particles.emitting = false

	rain_mat = StandardMaterial3D.new()
	rain_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	rain_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	rain_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	rain_mat.albedo_color = Color(0.78, 0.84, 0.90, 0.26)
	rain_mat.billboard_mode = BaseMaterial3D.BILLBOARD_FIXED_Y

	var qm := QuadMesh.new()
	qm.size = Vector2(0.0085, 0.52)
	qm.material = rain_mat
	rain_particles.mesh = qm
	add_child(rain_particles)


func cycle_time_preset() -> String:
	time_manual_idx += 1
	if time_manual_idx >= TIME_PRESETS.size():
		time_manual_idx = -1
		time_auto = true
		return "Время суток: авто-цикл (%02d:%02d)" % [int(hour) % 24, int(fmod(hour, 1.0) * 60.0)]
	time_auto = false
	var p: Dictionary = TIME_PRESETS[time_manual_idx]
	hour = p.hour
	_apply_frame(0.0)
	return "Время суток: %s (%02d:%02d)  ·  [T]" % [p.label, int(hour) % 24, int(fmod(hour, 1.0) * 60.0)]


func cycle_weather_preset() -> String:
	weather_manual_idx += 1
	if weather_manual_idx >= WEATHER_NAMES.size():
		weather_manual_idx = -1
		weather_auto = true
		weather_timer = 45.0
		return "Погода: авто-смена  ·  [Y]"
	weather_auto = false
	weather_idx = weather_manual_idx
	# Crisp fast visual feedback on manual switch!
	var wt: Dictionary = WEATHER_TARGETS[weather_idx]
	cur_cloud = lerpf(cur_cloud, wt.cloud, 0.72)
	cur_rain = lerpf(cur_rain, wt.rain, 0.72)
	cur_wind = lerpf(cur_wind, wt.wind, 0.72)
	cur_dim = lerpf(cur_dim, wt.dim, 0.72)
	cur_fog_add = lerpf(cur_fog_add, wt.fog_add, 0.72)
	cur_storm = lerpf(cur_storm, wt.storm, 0.72)
	glass_wetness = clampf(wt.rain * 0.95, 0.0, 1.0)
	_apply_frame(0.0)
	return "Погода: %s  ·  [Y]" % WEATHER_NAMES[weather_idx]


func set_look_direct(p_hour: float, p_weather: int) -> void:
	## Deterministic helper for inspection / tests.
	hour = fposmod(p_hour, 24.0)
	time_auto = false
	weather_auto = false
	weather_idx = clampi(p_weather, 0, Weather.STORM)
	var wt: Dictionary = WEATHER_TARGETS[weather_idx]
	cur_cloud = wt.cloud
	cur_rain = wt.rain
	cur_wind = wt.wind
	cur_dim = wt.dim
	cur_fog_add = wt.fog_add
	cur_storm = wt.storm
	glass_wetness = clampf(wt.rain * 0.95, 0.0, 1.0)
	_apply_frame(0.0)


func _sample_sky(h: float) -> Dictionary:
	var hr := fposmod(h, 24.0)
	var a: Dictionary = SKY_KEYS[0]
	var b: Dictionary = SKY_KEYS[1]
	for i in range(SKY_KEYS.size() - 1):
		if hr >= SKY_KEYS[i].h and hr <= SKY_KEYS[i + 1].h:
			a = SKY_KEYS[i]
			b = SKY_KEYS[i + 1]
			break
	var span: float = maxf(0.001, float(b.h) - float(a.h))
	var t := smoothstep(0.0, 1.0, (hr - float(a.h)) / span)
	var out := {}
	for k in a.keys():
		if k == "h":
			continue
		var va = a[k]
		var vb = b[k]
		if va is Color:
			out[k] = va.lerp(vb, t)
		else:
			out[k] = lerpf(float(va), float(vb), t)
	return out


func _process(delta: float) -> void:
	if not is_instance_valid(sky_mat) or not env:
		return
	# Never overwrite story edition-2 FURNACE sky!
	if env.sky and env.sky.sky_material != sky_mat:
		return

	elapsed += delta
	if time_auto:
		hour = fposmod(hour + delta * time_speed_hours_per_sec, 24.0)

	if weather_auto:
		weather_timer -= delta
		if weather_timer <= 0.0:
			weather_timer = randf_range(48.0, 82.0)
			# Natural Soviet Moscow weather progression (bias toward atmospheric sun/clouds/rain)
			var choices := [Weather.CLEAR, Weather.PARTLY, Weather.PARTLY, Weather.WINDY, Weather.RAIN, Weather.STORM]
			var next_w: int = choices[randi() % choices.size()]
			if next_w == weather_idx:
				next_w = (weather_idx + 1) % WEATHER_NAMES.size()
			weather_idx = next_w

	var wt: Dictionary = WEATHER_TARGETS[weather_idx]
	var blend_r := 1.0 - exp(-delta * 0.28)
	cur_cloud = lerpf(cur_cloud, wt.cloud, blend_r)
	cur_rain = lerpf(cur_rain, wt.rain, blend_r)
	cur_wind = lerpf(cur_wind, wt.wind, blend_r)
	cur_dim = lerpf(cur_dim, wt.dim, blend_r)
	cur_fog_add = lerpf(cur_fog_add, wt.fog_add, blend_r)
	cur_storm = lerpf(cur_storm, wt.storm, blend_r)

	# Window raindrops accumulate during rain and slowly dry when sun returns
	var target_wet: float = clampf(cur_rain * 0.96, 0.0, 1.0)
	glass_wetness = move_toward(glass_wetness, target_wet, delta * (0.14 if target_wet > glass_wetness else 0.05))

	# Distant storm heat-lightning flashes inside heavy clouds
	if cur_storm > 0.25:
		lightning_cooldown -= delta
		if lightning_cooldown <= 0.0:
			lightning_flash = randf_range(0.65, 1.0) * cur_storm
			lightning_cooldown = randf_range(4.0, 11.5)
			sky_mat.set_shader_parameter("lightning_dir", Vector3(-0.92, randf_range(0.12, 0.28), randf_range(-0.55, 0.55)).normalized())
	lightning_flash = move_toward(lightning_flash, 0.0, delta * 3.8)

	_apply_frame(delta)


func _apply_frame(delta: float) -> void:
	var s := _sample_sky(hour)
	# Drift clouds smoothly across the western courtyard sky (driven by live wind speed!)
	var drift_speed := 0.012 + cur_wind * 0.036
	cloud_drift += Vector2(drift_speed * 0.35, drift_speed) * delta

	# Overcast weather softens & greys the sky palette (Biplanes applyCover rule!)
	var overcast_tint := Color("#4c5660").lerp(Color("#121a26"), clampf(s.night_lamps, 0.0, 1.0))
	var cover_mix := cur_dim * 0.78
	var c_zenith: Color = s.zenith.lerp(overcast_tint * 0.78, cover_mix)
	var c_upper: Color = s.upper.lerp(overcast_tint * 0.90, cover_mix)
	var c_mid: Color = s.mid.lerp(overcast_tint * 1.05, cover_mix)
	var c_lower: Color = s.lower.lerp(overcast_tint * 1.15, cover_mix)
	var c_horizon: Color = s.horizon.lerp(overcast_tint * 1.22, cover_mix)

	# Sun arc across the western sky (rises in left-west at 05:30, peaks at 13:00, sets behind Corpus 07 at 19:15!)
	var day_u := clampf((hour - 5.2) / 14.2, 0.0, 1.0)
	var sun_elev := sin(day_u * PI) * 0.76 + 0.04
	var sun_z := lerpf(0.72, -0.58, day_u)
	var sun_dir := Vector3(-0.88, sun_elev, sun_z).normalized()

	# Moon arcs across the night sky smoothly
	var night_h := fposmod(hour + 12.0, 24.0)
	var night_u := clampf((night_h - 6.0) / 12.0, 0.0, 1.0)
	var moon_dir := Vector3(-0.86, 0.24 + sin(night_u * PI) * 0.34, lerpf(-0.42, 0.52, night_u)).normalized()

	var lum_vis := 1.0 - cur_dim * 0.85
	var c_lit: Color = s.cloud_lit.lerp(overcast_tint * 1.12, cur_dim * 0.65)
	var c_shd: Color = s.cloud_shd.lerp(overcast_tint * 0.62, cur_dim * 0.72)

	# Push all uniforms to the GPU sky shader
	sky_mat.set_shader_parameter("sky_zenith", c_zenith)
	sky_mat.set_shader_parameter("sky_upper", c_upper)
	sky_mat.set_shader_parameter("sky_mid", c_mid)
	sky_mat.set_shader_parameter("sky_lower", c_lower)
	sky_mat.set_shader_parameter("sky_horizon", c_horizon)

	sky_mat.set_shader_parameter("sun_dir", sun_dir)
	sky_mat.set_shader_parameter("sun_disc_col", s.sun_disc)
	sky_mat.set_shader_parameter("sun_glow_col", s.sun_glow)
	sky_mat.set_shader_parameter("sun_alpha", s.sun_a * lum_vis)
	sky_mat.set_shader_parameter("sun_rays_strength", s.rays * lum_vis)

	sky_mat.set_shader_parameter("moon_dir", moon_dir)
	sky_mat.set_shader_parameter("moon_alpha", s.moon * (0.25 + 0.75 * lum_vis))
	sky_mat.set_shader_parameter("moon_scale", 1.32)
	sky_mat.set_shader_parameter("moon_phase", 0.84)

	sky_mat.set_shader_parameter("stars_strength", s.stars * (1.0 - cur_dim * 0.90))
	sky_mat.set_shader_parameter("nebula_strength", s.nebula * (1.0 - cur_dim * 0.90))
	sky_mat.set_shader_parameter("cloud_cover", cur_cloud)
	sky_mat.set_shader_parameter("cloud_lit_col", c_lit)
	sky_mat.set_shader_parameter("cloud_shadow_col", c_shd)
	sky_mat.set_shader_parameter("cloud_rim_col", s.cloud_rim)
	sky_mat.set_shader_parameter("cloud_drift", cloud_drift)
	sky_mat.set_shader_parameter("cloud_morph", elapsed * (0.18 + cur_wind * 0.14))
	sky_mat.set_shader_parameter("lightning_flash", lightning_flash)

	# Sync exterior directional sun/moon light, indoor west window shaft, facade fill & atmospheric fog!
	var light_mult := (1.0 - cur_dim * 0.52) + lightning_flash * 0.55
	if sun_light:
		var active_dir := sun_dir if s.sun_a >= 0.10 else moon_dir
		sun_light.look_at_from_position(Vector3.ZERO, -active_dir, Vector3.UP)
		sun_light.light_color = s.sun_col.lerp(Color("#d8e6ff"), lightning_flash * 0.7)
		sun_light.light_energy = s.sun_e * light_mult
	if win_key_light:
		win_key_light.light_color = s.win_col.lerp(Color("#d4e4ff"), lightning_flash * 0.6)
		win_key_light.light_energy = s.win_e * (1.0 - cur_dim * 0.36) + lightning_flash * 0.45
	if facade_fill:
		facade_fill.light_color = s.facade_col.lerp(Color("#d8e6ff"), lightning_flash * 0.6)
		facade_fill.light_energy = s.facade_e * (1.0 - cur_dim * 0.34) + lightning_flash * 1.15
	if env:
		env.fog_light_color = s.fog_col.lerp(overcast_tint * 1.08, cur_dim * 0.65)
		env.fog_density = 0.0044 + cur_fog_add
		env.ambient_light_color = s.amb_col
		env.ambient_light_energy = s.amb_e * (1.0 - cur_dim * 0.18)

	# Courtyard streetlamps glow warm & bright at sunset, twilight, night & heavy rain!
	if lantern_mat:
		var lamp_on := clampf(s.night_lamps + cur_dim * 0.65, 0.15, 1.0)
		lantern_mat.emission_energy_multiplier = lerpf(0.55, 2.85, lamp_on)

	# Update raindrops on the west window glass
	for gm in window_glass_mats:
		gm.set_shader_parameter("wetness", glass_wetness)

	# 3D slanted rain streaks outside the window
	if rain_particles:
		var raining := cur_rain > 0.10
		rain_particles.emitting = raining
		if raining:
			rain_particles.scale_amount_min = 0.65 + 0.35 * cur_rain
			rain_particles.scale_amount_max = 0.85 + 0.40 * cur_rain
			rain_particles.direction = Vector3(0.08 * cur_wind, -1.0, 0.24 * cur_wind).normalized()
			rain_mat.albedo_color = Color(0.78, 0.84, 0.92, clampf(0.10 + cur_rain * 0.22, 0.08, 0.32)).lerp(Color("#2a3646"), s.night_lamps * 0.55)

	# Gentle organic wind sway on courtyard trees & bushes!
	var gust := 1.0 + 0.45 * sin(elapsed * (1.1 + cur_wind * 0.65))
	var sway_str := (0.18 + cur_wind * 0.82) * gust
	for item in sway_trees:
		var tr: Node3D = item.node
		var base_r: Vector3 = item.base_rot
		var ph: float = item.phase
		var amp: float = item.amp * sway_str
		tr.rotation.x = base_r.x + sin(elapsed * (1.6 + cur_wind * 0.9) + ph) * amp
		tr.rotation.z = base_r.z + cos(elapsed * (1.3 + cur_wind * 0.7) + ph * 1.3) * amp * 0.65
