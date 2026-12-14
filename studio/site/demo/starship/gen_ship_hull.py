# Rest of the ship behind the bridge: hull, decks, rooms, exterior.
# Exec'd by gen_starship.py (shares w, t, f, P, MAT, door, trim, cutp).
# Ship axis: nose +y (bridge, y -5..5), stern -y (y -37). Cutaway: no roof.

MAT.update({
 "cyan_holo": 'mat("forcefield", color=(0.3,0.8,1.0), alpha=0.25, emissive=(0.2,0.6,1.0), double_sided=true)',
 "glass": 'mat("glass", color=(0.7,0.9,1.0), alpha=0.2, roughness=0.05, double_sided=true)',
 "liquid": 'mat("bacta", color=(0.2,0.9,0.6), alpha=0.6, emissive=(0.1,0.6,0.35))',
 "fabric": 'mat("blanket", color=(0.35,0.38,0.45), roughness=0.95)',
 "white_soft": 'mat("mattress", color=(0.88,0.9,0.92), roughness=0.8)',
 "orange_core": 'mat("reactor_core", color=(1.0,0.5,0.15), emissive=(1.0,0.45,0.1))',
 "engine": 'mat("engine_glow", color=(0.4,0.7,1.0), emissive=(0.45,0.75,1.0))',
 "hazard": 'mat("hazard", color=(1.0,0.75,0.1), emissive=(0.35,0.25,0.02), roughness=0.5)',
 "wood": 'mat("table_top", color=(0.30,0.31,0.34), metallic=0.6, roughness=0.3)',
})

def bx(x0, x1, y0, y1, z0=0.0, z1=4.0):
    return f"box({f(x1-x0)}, {f(y1-y0)}, {f(z1-z0)}, at={t((x0+x1)/2, (y0+y1)/2, (z0+z1)/2)})"

def union(name, parts, mat):
    w(f"{name} = " + parts[0] + "".join(f" | add({p})" for p in parts[1:]) + " | " + MAT[mat])

# ---------- decks (floor) + belly ----------
w("\n# ===== ship hull behind the bridge =====")
union("decks", [bx(-9.7, -7.0, -2.2, 2.2, -0.1, 0), bx(7.0, 7.2, -5.0, 5.2, -0.1, 0), bx(-7.2, -7.0, -5.0, 5.2, -0.1, 0), bx(-7.2, 7.2, 5.0, 5.2, -0.1, 0), bx(-9.2, 9.2, -15.2, -5.0, -0.1, 0),
                bx(-10.2, 10.2, -25.2, -15.2, -0.1, 0), bx(-11.2, 11.2, -37.2, -25.2, -0.1, 0)],
      "hull2")
top = [(0,14),(7,5.2),(9.2,-5.2),(10.2,-15.2),(11.2,-25.2),(11.2,-37.2),(-11.2,-37.2),(-11.2,-25.2),(-10.2,-15.2),(-9.2,-5.2),(-7,5.2)]
bot = [(0,11),(5,3),(7,-5),(8,-15),(9,-25),(8.5,-35.5),(-8.5,-35.5),(-9,-25),(-8,-15),(-7,-5),(-5,3)]
w(f"belly = loft([(-2.6, {P(bot)}), (-0.1, {P(top)})]) | " + 'mat("hull_belly", color=(0.62,0.64,0.67), metallic=0.4, roughness=0.45)')
w('keel_light = box(0.3, 30, 0.04, at=(0, -16, -2.62)) | ' + MAT["red"])

# ---------- walls ----------
walls = [
  bx(7.0, 7.2, -5.2, 5.2),                 # bridge right
  bx(-9.2, 9.2, -5.2, -5.0),               # bridge rear / section A front
  bx(-9.2, -9.0, -15.2, -5.0), bx(9.0, 9.2, -15.2, -5.0),     # section A sides
  bx(-10.2, -1.5, -15.2, -15.0), bx(1.5, 10.2, -15.2, -15.0), # A/B
  bx(-10.2, -10.0, -25.2, -15.2), bx(10.0, 10.2, -25.2, -15.2),  # section B sides
  bx(-11.2, 11.2, -25.2, -25.0),           # B/C
  bx(-11.2, -11.0, -37.2, -25.2), bx(11.0, 11.2, -37.2, -25.2), bx(-11.2, 11.2, -37.2, -37.0),  # section C
  bx(-1.7, -1.5, -37.1, -25.1),            # hangar | engine room
  bx(-1.7, -1.5, -25.1, -5.1), bx(1.5, 1.7, -25.1, -5.1),     # corridor
]
walls += [bx(-1.6, 1.6, y - 0.15, y + 0.15, 3.6, 4.0) for y in (-7.5, -12.5, -17.5, -22.5)]  # corridor ribs

# doors: (center x, center y, wall runs along 'x' or 'y', trim colour)
doors = [(0.0, -5.1, "x", "cyan"), (-1.6, -10.0, "y", "cyan"), (1.6, -10.0, "y", "cyan"),
         (-1.6, -20.0, "y", "cyan"), (1.6, -20.0, "y", "cyan"), (0.0, -25.1, "x", "cyan"),
         (-1.6, -31.0, "y", "cyan")]
def oriented(src, along):
    return src + " | rot(90,0,0)" + (" | rot(0,0,90)" if along == "y" else "")
cuts = [oriented(f"extrude2d({P(door)}, z0=-0.5, z1=0.5)", al) + f" | move({f(x)}, {f(y)}, 0)" for x, y, al, _ in doors]
cuts.append(bx(-11.7, -10.5, -34.5, -27.5, -0.5, 3.3))  # hangar bay opening
aw = [bx(-9.7, -7.2, 2.0, 2.2), bx(-9.7, -7.2, -2.2, -2.0), bx(-9.7, -9.5, -2.2, 2.2)]
w("airlock_walls = " + aw[0] + "".join(f" | add({p})" for p in aw[1:]) + " | cut(" + oriented(f"extrude2d({P(door)}, z0=-0.5, z1=0.5)", "y") + " | move(-9.6, 0, 0)) | " + MAT["hull"])
for sgn, tag in ((1, "a"), (-1, "b")):
    tr = oriented(f"extrude2d({P(trim)}, z0=-0.02, z1=0.02) | cut(extrude2d({P(cutp)}, z0=-0.1, z1=0.1))", "y")
    w(f"hatch_trim_{tag} = {tr} | move({f(-9.6 + sgn*0.12)}, 0, 0) | " + MAT["red"])
w("hull_walls = " + walls[0] + "".join(f" | add({p})" for p in walls[1:]) + "".join(f" | cut({c})" for c in cuts) + " | " + MAT["hull"])
for i, (x, y, al, col) in enumerate(doors):
    nx, ny = (0.12, 0) if al == "y" else (0, 0.12)
    for sgn, tag in ((1, "a"), (-1, "b")):
        tr = oriented(f"extrude2d({P(trim)}, z0=-0.02, z1=0.02) | cut(extrude2d({P(cutp)}, z0=-0.1, z1=0.1))", al)
        w(f"door{i}_trim_{tag} = {tr} | move({f(x + sgn*nx)}, {f(y + sgn*ny)}, 0) | " + MAT[col])
# outer airlock hatch (closed)
w(oriented(f"airlock_hatch = extrude2d({P(door)}, z0=-0.04, z1=0.04)", "y") + " | move(-9.6, 0, 0) | " + MAT["dark"])
L[-1] = L[-1].replace("rot(90,0,0) | rot(0,0,90) | move(-9.6", "rot(90,0,0) | rot(0,0,90) | move(-9.6")

# corridor lighting
w('corridor_floor = box(0.12, 19.6, 0.01, at=(0, -15.1, 0.005)) | ' + MAT["cyan"])
w('corridor_strip_l = box(0.02, 19.8, 0.06, at=(-1.49, -15.1, 3.3)) | ' + MAT["white"])
w('corridor_strip_r = box(0.02, 19.8, 0.06, at=(1.49, -15.1, 3.3)) | ' + MAT["white"])
w('airlock_light = box(2.3, 0.02, 0.06, at=(-8.35, 1.99, 3.0)) | ' + MAT["red"])

# ---------- A-left: briefing room ----------
w("\n# --- briefing room (A-left) ---")
union("brief_table", ["box(4.4, 1.6, 0.08, at=(-5.5, -10, 0.76))", "box(3.0, 0.5, 0.72, at=(-5.5, -10, 0.36))"], "wood")
w('brief_table_light = box(4.0, 0.06, 0.01, at=(-5.5, -10, 0.805)) | ' + MAT["cyan"])
k = 0
for x in (-7.1, -6.0, -4.9, -3.8):
    w(f"brief_chair_{k} = chair() | move({f(x)}, -11.45, 0) | " + MAT["leather"]); k += 1
    w(f"brief_chair_{k} = chair() | rot(0,0,180) | move({f(x)}, -8.55, 0) | " + MAT["leather"]); k += 1
w(f"brief_chair_{k} = chair() | rot(0,0,-90) | move(-8.3, -10, 0) | " + MAT["leather"])
w('brief_screen_frame = box(0.06, 3.2, 1.8, at=(-8.97, -10, 2.2)) | ' + MAT["dark"])
w('brief_screen = box(0.01, 3.0, 1.6, at=(-8.935, -10, 2.2)) | ' + MAT["blue_scr"])
w(f"brief_holo = sphere(0.3) | move(-5.5, -10, 1.25) | " + 'mat("holo", color=(0.3,0.7,1.0), alpha=0.35, emissive=(0.25,0.65,1.0), double_sided=true)')

# ---------- A-right: medbay ----------
w("\n# --- medbay (A-right) ---")
for i, y in enumerate((-7.0, -10.0, -13.0)):
    w(f"med_bed_{i} = box(2.0, 0.9, 0.5, at=(7.95, {f(y)}, 0.25)) | add(box(0.12, 0.9, 0.5, at=(8.89, {f(y)}, 0.75))) | " + MAT["hull2"])
    w(f"med_mattress_{i} = box(1.8, 0.8, 0.12, at=(7.92, {f(y)}, 0.56)) | " + MAT["white_soft"])
    w(f"med_monitor_{i} = box(0.04, 0.6, 0.4, at=(8.98, {f(y)}, 1.55)) | " + MAT["green_scr"])
union("med_tank", ["cyl(0.8, 0.3, segs=48, at=(4.0, -13.3, 0.15))", "cyl(0.8, 0.3, segs=48, at=(4.0, -13.3, 2.65))"]
      + [f"cyl(0.04, 2.2, at={t(4.0 + 0.72*math.cos(a), -13.3 + 0.72*math.sin(a), 1.4)})" for a in (0.5, 2.6, 4.7)], "hull2")
w('med_tank_glass = pipe(0.65, 0.6, 2.2) | align_z0(0.3) | move(4.0, -13.3, 0) | ' + MAT["glass"])
w('med_tank_liquid = cyl(0.58, 2.0, segs=48, at=(4.0, -13.3, 1.3)) | ' + MAT["liquid"])
w('med_cabinet = box(2.0, 0.6, 2.0, at=(4.5, -5.5, 1.0)) | bevel(sharp, 0.02) | ' + MAT["hull"])
w('med_cabinet_light = box(0.5, 0.01, 0.5, at=(4.5, -5.805, 1.5)) | ' + MAT["red_scr"])
w('med_console = console(1.2) | rot(0,0,180) | move(4.0, -8.0, 0) | ' + MAT["console"])
w('med_console_screen = cscreen(1.2) | rot(0,0,180) | move(4.0, -8.0, 0) | ' + MAT["green_scr"])

# ---------- B-left: crew quarters ----------
w("\n# --- crew quarters (B-left) ---")
for i, y in enumerate((-16.6, -19.0, -21.4)):
    posts = [f"box(0.08, 0.08, 2.4, at={t(px, y + py, 1.2)})" for px in (-9.91, -7.99) for py in (-0.46, 0.46)]
    union(f"bunk_{i}", [f"box(2.0, 1.0, 0.25, at={t(-8.95, y, 0.325)})", f"box(2.0, 1.0, 0.2, at={t(-8.95, y, 1.6)})"] + posts, "dark")
    w(f"bunk_{i}_low = box(1.8, 0.8, 0.14, at={t(-8.95, y, 0.52)}) | " + MAT["fabric"])
    w(f"bunk_{i}_up = box(1.8, 0.8, 0.14, at={t(-8.95, y, 1.77)}) | " + MAT["fabric"])
    w(f"footlocker_{i} = box(0.8, 0.6, 0.45, at={t(-7.25, y, 0.225)}) | bevel(sharp, 0.02) | " + 'mat("crate", color=(0.55,0.50,0.42), metallic=0.4, roughness=0.6)')
handles = [f"box(0.04, 0.03, 0.3, at={t(x, -24.385, 1.2)})" for x in (-7.15, -6.15, -5.15, -4.15)]
union("lockers", ["box(4.0, 0.6, 2.2, at=(-5.5, -24.7, 1.1))"] + [f"box(0.02, 0.605, 2.1, at={t(x, -24.6975, 1.1)})" for x in (-6.5, -5.5, -4.5)] + handles, "hull2")
w('lockers_light = box(4.0, 0.01, 0.04, at=(-5.5, -24.395, 2.17)) | ' + MAT["amber_scr"])
union("crew_desk", ["box(1.4, 0.7, 0.06, at=(-3.2, -15.75, 0.75))", "box(0.06, 0.6, 0.72, at=(-3.85, -15.75, 0.36))", "box(0.06, 0.6, 0.72, at=(-2.55, -15.75, 0.36))"], "hull2")
w('crew_desk_pad = box(0.4, 0.3, 0.02, at=(-3.2, -15.7, 0.79)) | ' + MAT["blue_scr"])
w('crew_chair = chair() | move(-3.2, -16.75, 0) | ' + MAT["leather"])

# ---------- B-right: mess hall ----------
w("\n# --- mess hall (B-right) ---")
w('galley_counter = box(0.8, 5.0, 1.0, at=(9.6, -20, 0.5)) | bevel(top_rim, 0.02) | ' + MAT["hull"])
w('galley_cabinets = box(0.5, 5.0, 1.0, at=(9.75, -20, 2.3)) | ' + MAT["hull2"])
w('galley_panel = box(0.02, 4.8, 0.5, at=(9.99, -20, 1.4)) | ' + MAT["amber_scr"])
w('galley_light = box(0.01, 4.8, 0.04, at=(9.495, -20, 1.85)) | ' + MAT["white"])
w('_stool = cyl(0.05, 0.45, at=(0,0,0.225)) | add(cyl(0.22, 0.06, segs=32, at=(0,0,0.48))) | add(cyl(0.2, 0.02, segs=32, at=(0,0,0.01))) | ' + MAT["dark"])
for i, (tx, ty) in enumerate(((5.0, -17.9), (5.0, -22.1))):
    w(f"mess_table_{i} = revolve([(0,0),(0.35,0),(0.08,0.05),(0.08,0.72),(0.75,0.72),(0.75,0.78),(0,0.78)], segs=48) | move({f(tx)}, {f(ty)}, 0) | " + MAT["wood"])
pts = [t(tx + dx, ty + dy, 0) for tx, ty in ((5.0, -17.9), (5.0, -22.1)) for dx, dy in ((1.05, 0), (-1.05, 0), (0, 1.05), (0, -1.05))]
w("mess_stools = inst(_stool, at=[" + ", ".join(pts) + "])")

# ---------- C-left: hangar with shuttle ----------
w("\n# --- hangar (C-left) with a small shuttle, force-field bay door ---")
shuttle = [
  "cyl(0.8, 3.6, axis=y, at=(0, 0, 1.5))",
  "sphere(0.8) | scale(1, 1.6, 1) | move(0, 1.8, 1.5)",
  "box(1.4, 0.6, 1.2, at=(0, -2.0, 1.5))",
  "extrude2d([(0.7,1.0),(3.0,-1.2),(3.0,-2.0),(0.7,-2.0)], z0=1.35, z1=1.5)",
  "extrude2d([(-0.7,1.0),(-0.7,-2.0),(-3.0,-2.0),(-3.0,-1.2)], z0=1.35, z1=1.5)",
  "box(0.1, 1.2, 1.0, at=(0, -1.6, 2.6))",
  "sphere(0.5) | scale(0.9, 1.6, 0.7) | move(0, 1.0, 2.1)",
  "box(0.12, 0.12, 0.9, at=(0.5, 0.8, 0.45))", "box(0.12, 0.12, 0.9, at=(-0.5, 0.8, 0.45))",
  "box(0.12, 0.12, 0.9, at=(0.5, -1.2, 0.45))", "box(0.12, 0.12, 0.9, at=(-0.5, -1.2, 0.45))",
  "box(0.15, 2.6, 0.08, at=(0.5, -0.2, 0.04))", "box(0.15, 2.6, 0.08, at=(-0.5, -0.2, 0.04))",
]
w("shuttle = " + shuttle[0] + "".join(f" | add({p})" for p in shuttle[1:]) + " | rot(0,0,90) | move(-6.5, -31, 0) | " + 'mat("shuttle", color=(0.86,0.87,0.88), metallic=0.3, roughness=0.35)')
w("shuttle_glow = box(1.2, 0.02, 1.0, at=(0, -2.31, 1.5)) | rot(0,0,90) | move(-6.5, -31, 0) | " + MAT["engine"])
w("shuttle_stripe = box(0.02, 0.4, 0.15, at=(-0.71, -2.06, 1.8)) | rot(0,0,90) | move(-6.5, -31, 0) | " + MAT["red"])
union("hangar_marks", [bx(-9.9, -3.1, -34.7, -34.55, 0, 0.01), bx(-9.9, -3.1, -27.45, -27.3, 0, 0.01),
                       bx(-9.9, -9.75, -34.55, -27.45, 0, 0.01), bx(-3.25, -3.1, -34.55, -27.45, 0, 0.01)], "hazard")
w('bay_field = box(0.04, 7.0, 3.3, at=(-11.1, -31, 1.65)) | ' + MAT["cyan_holo"])
w('bay_light = box(0.02, 7.0, 0.06, at=(-10.99, -31, 3.5)) | ' + MAT["hazard"])
for i, x in enumerate((-10.3, -9.1)):
    w(f"fuel_tank_{i} = cyl(0.5, 2.0, segs=40, at={t(x, -36.4, 1.0)}) | add(sphere(0.5) | move({f(x)}, -36.4, 2.0)) | " + 'mat("canister", color=(0.55,0.12,0.10), metallic=0.5, roughness=0.45)')
w('hangar_crates = box(1.0, 1.0, 1.0, at=(-3.0, -36.4, 0.5)) | add(box(0.8, 0.8, 0.7, at=(-3.0, -36.4, 1.35))) | add(box(1.0, 1.0, 0.8, at=(-3.98, -36.4, 0.4))) | bevel(sharp, 0.03) | mat("crate", color=(0.55,0.50,0.42), metallic=0.4, roughness=0.6)')

# ---------- C-right: reactor room ----------
w("\n# --- reactor room (C-right) ---")
rx, ry = 5.5, -31.0
frame = [f"cyl(1.8, 0.4, segs=64, at={t(rx, ry, 0.2)})", f"cyl(1.2, 0.3, segs=64, at={t(rx, ry, 3.75)})"]
frame += [f"cyl(0.07, 3.2, at={t(rx + 1.0*math.cos(a), ry + 1.0*math.sin(a), 2.0)})" for a in (0.785, 2.356, 3.927, 5.498)]
frame += [f"torus(1.0, 0.08) | move({f(rx)}, {f(ry)}, {f(z)})" for z in (1.2, 2.2, 3.2)]
frame += [f"cyl(0.15, {f(abs(-37.0 - ry))}, axis=y, at={t(rx, (ry - 37.0)/2, 3.75)})"]
union("reactor", frame, "dark")
w(f"reactor_core = cyl(0.6, 3.2, segs=48, at={t(rx, ry, 2.0)}) | " + MAT["orange_core"])
w(f"reactor_ring = torus(2.1, 0.04) | move({f(rx)}, {f(ry)}, 0.04) | " + MAT["orange_core"])
for i, y in enumerate((-27.5, -34.5)):
    w(f"eng_console_{i} = console() | rot(0,0,-90) | move(10.3, {f(y)}, 0) | " + MAT["console"])
    w(f"eng_console_{i}_screen = cscreen() | rot(0,0,-90) | move(10.3, {f(y)}, 0) | " + MAT["amber_scr"])
for i, x in enumerate((-0.6, 0.6)):
    w(f"coolant_{i} = cyl(0.5, 2.6, segs=40, at={t(x, -36.4, 1.3)}) | add(sphere(0.5) | move({f(x)}, -36.4, 2.6)) | " + 'mat("coolant", color=(0.25,0.45,0.75), metallic=0.6, roughness=0.35)')
w('eng_pipe = cyl(0.12, 12.5, axis=x, at=(4.75, -36.88, 3.4)) | mat("pipe", color=(0.35,0.36,0.38), metallic=0.9, roughness=0.3)')

# ---------- exterior: thrusters, wings ----------
w("\n# --- exterior: main thrusters and wings ---")
thr = ["box(16, 1.2, 2.4, at=(0, -37.8, 1.6))"]
thr += [f"cyl(1.8, 4.5, segs=48, axis=y, at={t(x, -39.45, 1.6)})" for x in (-7, 0, 7)]
w("thrusters = " + thr[0] + "".join(f" | add({p})" for p in thr[1:]) + "".join(f" | cut(cyl(1.45, 1.2, segs=48, axis=y, at={t(x, -41.7, 1.6)}))" for x in (-7, 0, 7)) + " | " + MAT["hull2"])
w('_thrust_glow = cyl(1.42, 0.04, segs=48, axis=y) | ' + MAT["engine"])
w("thruster_glow = inst(_thrust_glow, at=[" + ", ".join(t(x, -41.12, 1.6) for x in (-7, 0, 7)) + "])")
for side, name in ((1, "wing_r"), (-1, "wing_l")):
    pts = [(11.2, -26), (16, -31), (16, -35), (11.2, -36.5)]
    if side < 0:
        pts = [(-x, y) for x, y in reversed(pts)]
    w(f"{name} = extrude2d({P(pts)}, z0=3.4, z1=3.65) | add(box(0.25, 3.0, 1.6, at={t(side*16.1, -33, 3.5)})) | " + MAT["hull"])
    w(f"{name}_light = box(0.02, 0.4, 0.15, at={t(side*16.235, -31.8, 3.9)}) | " + (MAT["red"] if side < 0 else MAT["green_scr"]))
