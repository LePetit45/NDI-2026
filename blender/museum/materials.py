"""Procedural materials: warm limestone, polished floor, white plinths.

Everything is procedural and projected in world space (triplanar), so the
geometry needs no UVs and the stone scale is the same on every wall.
"""

import bpy


def _principled(mat):
    nodes = mat.node_tree.nodes
    bsdf = nodes.get('Principled BSDF')
    return nodes, mat.node_tree.links, bsdf


def _new(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat


def _triplanar_brick(nodes, links, brick_w, row_h, mortar, offset, colors, x=-900):
    """Three Brick textures projected along X, Y and Z, blended by the normal.

    Returns (color_socket, fac_socket).
    """
    geo = nodes.new('ShaderNodeNewGeometry')
    geo.location = (x - 600, 0)
    sep_p = nodes.new('ShaderNodeSeparateXYZ')
    sep_p.location = (x - 400, 100)
    links.new(geo.outputs['Position'], sep_p.inputs[0])

    # Blend weights: |n|^6, normalised.
    sep_n = nodes.new('ShaderNodeSeparateXYZ')
    sep_n.location = (x - 400, -300)
    links.new(geo.outputs['Normal'], sep_n.inputs[0])
    weights = []
    for i, axis in enumerate('XYZ'):
        ab = nodes.new('ShaderNodeMath')
        ab.operation = 'ABSOLUTE'
        ab.location = (x - 250, -250 - 60 * i)
        links.new(sep_n.outputs[axis], ab.inputs[0])
        pw = nodes.new('ShaderNodeMath')
        pw.operation = 'POWER'
        pw.inputs[1].default_value = 6.0
        pw.location = (x - 120, -250 - 60 * i)
        links.new(ab.outputs[0], pw.inputs[0])
        weights.append(pw.outputs[0])

    # Projections: X-facing walls use (y, z), Y-facing use (x, z), floor (x, y).
    planes = [('Y', 'Z'), ('X', 'Z'), ('X', 'Y')]
    results = []
    for i, (a, b) in enumerate(planes):
        comb = nodes.new('ShaderNodeCombineXYZ')
        comb.location = (x - 200, 300 - 220 * i)
        links.new(sep_p.outputs[a], comb.inputs['X'])
        links.new(sep_p.outputs[b], comb.inputs['Y'])
        brick = nodes.new('ShaderNodeTexBrick')
        brick.location = (x, 300 - 220 * i)
        brick.offset = offset
        if offset:
            brick.squash = 0.72
            brick.squash_frequency = 3
        brick.inputs['Scale'].default_value = 1.0
        brick.inputs['Brick Width'].default_value = brick_w
        brick.inputs['Row Height'].default_value = row_h
        brick.inputs['Mortar Size'].default_value = mortar
        brick.inputs['Mortar Smooth'].default_value = 0.3
        brick.inputs['Bias'].default_value = 0.0
        brick.inputs['Color1'].default_value = (*colors[0], 1)
        brick.inputs['Color2'].default_value = (*colors[1], 1)
        brick.inputs['Mortar'].default_value = (*colors[2], 1)
        links.new(comb.outputs[0], brick.inputs['Vector'])
        results.append(brick)

    def blend(sock_name):
        # (a*wa + b*wb + c*wc) / (wa + wb + wc), done with vector math.
        acc = None
        for brick, w in zip(results, weights):
            m = nodes.new('ShaderNodeVectorMath')
            m.operation = 'SCALE'
            links.new(brick.outputs[sock_name], m.inputs[0])
            links.new(w, m.inputs['Scale'])
            if acc is None:
                acc = m.outputs[0]
            else:
                add = nodes.new('ShaderNodeVectorMath')
                add.operation = 'ADD'
                links.new(acc, add.inputs[0])
                links.new(m.outputs[0], add.inputs[1])
                acc = add.outputs[0]
        s1 = nodes.new('ShaderNodeMath')
        s1.operation = 'ADD'
        links.new(weights[0], s1.inputs[0])
        links.new(weights[1], s1.inputs[1])
        s2 = nodes.new('ShaderNodeMath')
        s2.operation = 'ADD'
        links.new(s1.outputs[0], s2.inputs[0])
        links.new(weights[2], s2.inputs[1])
        inv = nodes.new('ShaderNodeMath')
        inv.operation = 'DIVIDE'
        inv.inputs[0].default_value = 1.0
        links.new(s2.outputs[0], inv.inputs[1])
        out = nodes.new('ShaderNodeVectorMath')
        out.operation = 'SCALE'
        links.new(acc, out.inputs[0])
        links.new(inv.outputs[0], out.inputs['Scale'])
        return out.outputs[0]

    return blend('Color'), blend('Fac')


def _sock(sockets, name, kind='RGBA'):
    return next(x for x in sockets if x.name == name and x.type == kind)


def _noise(nodes, links, scale, detail=6.0, roughness=0.6):
    n = nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = roughness
    geo = nodes.new('ShaderNodeNewGeometry')
    links.new(geo.outputs['Position'], n.inputs['Vector'])
    return n


def _stone_surface(mat, color_sock, mortar_fac, rough_base, bump_strength,
                   tint=(1.0, 1.0, 1.0), dirt=0.35):
    """Common finish: large-scale tint variation, roughness and bump."""
    nodes, links, bsdf = _principled(mat)

    # Large patches of slightly darker / lighter stone.
    patches = _noise(nodes, links, 0.35, 4.0, 0.55)
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (1 - dirt * 0.5, 1 - dirt * 0.55, 1 - dirt * 0.65, 1)
    ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1)
    links.new(patches.outputs['Fac'], ramp.inputs['Fac'])
    mul = nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    links.new(color_sock, _sock(mul.inputs, 'A'))
    links.new(ramp.outputs['Color'], _sock(mul.inputs, 'B'))

    tint_mix = nodes.new('ShaderNodeMix')
    tint_mix.data_type = 'RGBA'
    tint_mix.blend_type = 'MULTIPLY'
    tint_mix.inputs['Factor'].default_value = 1.0
    links.new(_sock(mul.outputs, 'Result'), _sock(tint_mix.inputs, 'A'))
    _sock(tint_mix.inputs, 'B').default_value = (*tint, 1)
    links.new(_sock(tint_mix.outputs, 'Result'), bsdf.inputs['Base Color'])

    # Fine grain for the bump.
    grain = _noise(nodes, links, 18.0, 10.0, 0.7)
    rough = nodes.new('ShaderNodeMapRange')
    rough.inputs['To Min'].default_value = rough_base - 0.08
    rough.inputs['To Max'].default_value = min(1.0, rough_base + 0.08)
    links.new(grain.outputs['Fac'], rough.inputs['Value'])
    links.new(rough.outputs['Result'], bsdf.inputs['Roughness'])

    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = bump_strength
    bump.inputs['Distance'].default_value = 0.04
    height = nodes.new('ShaderNodeMath')
    height.operation = 'SUBTRACT'
    if mortar_fac is not None:
        links.new(mortar_fac, height.inputs[1])
        height.inputs[0].default_value = 1.0
        h2 = nodes.new('ShaderNodeMath')
        h2.operation = 'MULTIPLY_ADD'
        links.new(grain.outputs['Fac'], h2.inputs[0])
        h2.inputs[1].default_value = 0.35
        links.new(height.outputs[0], h2.inputs[2])
        links.new(h2.outputs[0], bump.inputs['Height'])
    else:
        links.new(grain.outputs['Fac'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return bsdf


def make_materials():
    m = {}

    # Ashlar limestone for walls and vaults (blocks 60 x 30 cm).
    stone = _new('Pierre_appareillee')
    nodes, links, _ = _principled(stone)
    col, fac = _triplanar_brick(
        nodes, links, 0.62, 0.31, 0.012, 0.5,
        [(0.56, 0.47, 0.32), (0.44, 0.35, 0.22), (0.30, 0.25, 0.18)])
    _stone_surface(stone, col, fac, 0.85, 0.9, dirt=0.55)
    m['stone'] = stone

    # Dressed stone (pilasters, ribs, cornices): smooth, a little lighter.
    dressed = _new('Pierre_taillee')
    nodes, links, bsdf = _principled(dressed)
    rgb = nodes.new('ShaderNodeRGB')
    rgb.outputs[0].default_value = (0.60, 0.51, 0.37, 1)
    _stone_surface(dressed, rgb.outputs[0], None, 0.7, 0.12, dirt=0.25)
    m['dressed'] = dressed

    # Polished limestone floor, 1 m slabs.
    floor = _new('Sol_pierre_polie')
    nodes, links, bsdf = _principled(floor)
    col, fac = _triplanar_brick(
        nodes, links, 1.0, 1.0, 0.004, 0.0,
        [(0.56, 0.47, 0.35), (0.50, 0.42, 0.31), (0.26, 0.21, 0.16)])
    _stone_surface(floor, col, fac, 0.16, 0.15, dirt=0.3)
    bsdf.inputs['Coat Weight'].default_value = 0.25
    bsdf.inputs['Coat Roughness'].default_value = 0.08
    m['floor'] = floor

    # Dark polished stone for the Greek key inlay.
    inlay = _new('Incrustation_meandre')
    _, _, bsdf = _principled(inlay)
    bsdf.inputs['Base Color'].default_value = (0.11, 0.075, 0.05, 1)
    bsdf.inputs['Roughness'].default_value = 0.12
    m['inlay'] = inlay

    # Contemporary white plinths.
    white = _new('Socle_blanc')
    _, _, bsdf = _principled(white)
    bsdf.inputs['Base Color'].default_value = (0.80, 0.79, 0.76, 1)
    bsdf.inputs['Roughness'].default_value = 0.45
    m['white'] = white

    glass = _new('Verre')
    _, _, bsdf = _principled(glass)
    bsdf.inputs['Base Color'].default_value = (0.95, 0.97, 0.97, 1)
    bsdf.inputs['Roughness'].default_value = 0.0
    bsdf.inputs['Transmission Weight'].default_value = 1.0
    bsdf.inputs['IOR'].default_value = 1.5
    m['glass'] = glass

    metal = _new('Metal_noir')
    _, _, bsdf = _principled(metal)
    bsdf.inputs['Base Color'].default_value = (0.02, 0.02, 0.02, 1)
    bsdf.inputs['Metallic'].default_value = 0.7
    bsdf.inputs['Roughness'].default_value = 0.35
    m['metal'] = metal

    bronze = _new('Bronze')
    _, _, bsdf = _principled(bronze)
    bsdf.inputs['Base Color'].default_value = (0.42, 0.26, 0.12, 1)
    bsdf.inputs['Metallic'].default_value = 1.0
    bsdf.inputs['Roughness'].default_value = 0.32
    m['bronze'] = bronze

    grille = _new('Grille_ventilation')
    nodes, links, bsdf = _principled(grille)
    wave = nodes.new('ShaderNodeTexWave')
    wave.inputs['Scale'].default_value = 1.0
    wave.inputs['Distortion'].default_value = 0.0
    wave.bands_direction = 'Z'
    geo = nodes.new('ShaderNodeNewGeometry')
    sc = nodes.new('ShaderNodeVectorMath')
    sc.operation = 'SCALE'
    sc.inputs['Scale'].default_value = 25.0
    links.new(geo.outputs['Position'], sc.inputs[0])
    links.new(sc.outputs[0], wave.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.005, 0.005, 0.005, 1)
    ramp.color_ramp.elements[1].color = (0.12, 0.11, 0.10, 1)
    links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Metallic'].default_value = 0.6
    bsdf.inputs['Roughness'].default_value = 0.5
    m['grille'] = grille

    return m


def accent_emission(name, color, strength):
    """Emissive strip in the room accent colour (hidden cove light)."""
    mat = _new(name)
    nodes, links, bsdf = _principled(mat)
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Emission Color'].default_value = (*color, 1)
    bsdf.inputs['Emission Strength'].default_value = strength
    return mat


# --------------------------------------------------------------------------
# Factories used by the room themes
# --------------------------------------------------------------------------

def stone_variant(name, colors, tint=(1, 1, 1), dirt=0.55, block=(0.62, 0.31)):
    mat = _new(name)
    nodes, links, _ = _principled(mat)
    col, fac = _triplanar_brick(nodes, links, block[0], block[1], 0.012, 0.5, colors)
    _stone_surface(mat, col, fac, 0.85, 0.9, tint=tint, dirt=dirt)
    return mat


def dressed_variant(name, color, dirt=0.25):
    mat = _new(name)
    nodes, links, _ = _principled(mat)
    rgb = nodes.new('ShaderNodeRGB')
    rgb.outputs[0].default_value = (*color, 1)
    _stone_surface(mat, rgb.outputs[0], None, 0.7, 0.12, dirt=dirt)
    return mat


def tile_floor(name, size, colors, roughness=0.2, coat=0.2, offset=0.0,
               mortar_metal=False, dirt=0.3):
    """Tiled / planked floor. size = (tile length, tile width)."""
    mat = _new(name)
    nodes, links, bsdf = _principled(mat)
    col, fac = _triplanar_brick(nodes, links, size[0], size[1], 0.004 if not mortar_metal else 0.012,
                                offset, colors)
    _stone_surface(mat, col, fac, roughness, 0.12, dirt=dirt)
    bsdf.inputs['Coat Weight'].default_value = coat
    bsdf.inputs['Coat Roughness'].default_value = 0.06
    if mortar_metal:
        # Joints become metallic lines (brass / gold inlay look)
        links.new(fac, bsdf.inputs['Metallic'])
    return mat


def simple(name, color, roughness=0.5, metallic=0.0, emission=None, strength=0.0,
           transmission=0.0, alpha=1.0):
    mat = _new(name)
    _, _, bsdf = _principled(mat)
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Transmission Weight'].default_value = transmission
    bsdf.inputs['Alpha'].default_value = alpha
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = strength
    return mat


def noisy(name, c1, c2, scale, roughness=0.6, metallic=0.0, bump=0.2):
    """Two colours mixed by a noise: rust planet, sand, bark, foliage…"""
    mat = _new(name)
    nodes, links, bsdf = _principled(mat)
    n = _noise(nodes, links, scale, 8.0, 0.62)
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (*c1, 1)
    ramp.color_ramp.elements[1].position = 0.65
    ramp.color_ramp.elements[1].color = (*c2, 1)
    links.new(n.outputs['Fac'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    b = nodes.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = bump
    links.new(n.outputs['Fac'], b.inputs['Height'])
    links.new(b.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def starry_vault(name):
    """Night-blue vault with a field of small stars (Voronoi points)."""
    mat = _new(name)
    nodes, links, bsdf = _principled(mat)
    bsdf.inputs['Base Color'].default_value = (0.012, 0.022, 0.06, 1)
    bsdf.inputs['Roughness'].default_value = 0.8
    geo = nodes.new('ShaderNodeNewGeometry')
    out = None
    for scale, thr, power in ((3.0, 0.035, 60.0), (9.0, 0.05, 25.0)):
        vor = nodes.new('ShaderNodeTexVoronoi')
        vor.feature = 'F1'
        vor.inputs['Scale'].default_value = scale
        vor.inputs['Randomness'].default_value = 1.0
        if 'W' in vor.inputs:
            pass
        links.new(geo.outputs['Position'], vor.inputs['Vector'])
        lt = nodes.new('ShaderNodeMath')
        lt.operation = 'LESS_THAN'
        lt.inputs[1].default_value = thr
        links.new(vor.outputs['Distance'], lt.inputs[0])
        mul = nodes.new('ShaderNodeMath')
        mul.operation = 'MULTIPLY'
        mul.inputs[1].default_value = power
        links.new(lt.outputs[0], mul.inputs[0])
        if out is None:
            out = mul.outputs[0]
        else:
            add = nodes.new('ShaderNodeMath')
            add.operation = 'ADD'
            links.new(out, add.inputs[0])
            links.new(mul.outputs[0], add.inputs[1])
            out = add.outputs[0]
    bsdf.inputs['Emission Color'].default_value = (0.85, 0.9, 1.0, 1)
    links.new(out, bsdf.inputs['Emission Strength'])
    return mat


def lattice(name, wood, cell=0.16, bar=0.22):
    """Mashrabiya: wooden lattice of diamonds, holes are transparent."""
    mat = _new(name)
    nodes, links, bsdf = _principled(mat)
    bsdf.inputs['Base Color'].default_value = (*wood, 1)
    bsdf.inputs['Roughness'].default_value = 0.55
    geo = nodes.new('ShaderNodeNewGeometry')
    sep = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Position'], sep.inputs[0])
    # Horizontal coordinate along the panel: x + y covers every wall direction.
    h = nodes.new('ShaderNodeMath')
    h.operation = 'ADD'
    links.new(sep.outputs['X'], h.inputs[0])
    links.new(sep.outputs['Y'], h.inputs[1])
    masks = []
    for sign in (1, -1):
        d = nodes.new('ShaderNodeMath')
        d.operation = 'MULTIPLY_ADD'
        d.inputs[1].default_value = sign
        links.new(h.outputs[0], d.inputs[0])
        links.new(sep.outputs['Z'], d.inputs[2])
        sc = nodes.new('ShaderNodeMath')
        sc.operation = 'DIVIDE'
        sc.inputs[1].default_value = cell
        links.new(d.outputs[0], sc.inputs[0])
        fr = nodes.new('ShaderNodeMath')
        fr.operation = 'FRACT'
        links.new(sc.outputs[0], fr.inputs[0])
        lt = nodes.new('ShaderNodeMath')
        lt.operation = 'LESS_THAN'
        lt.inputs[1].default_value = bar
        links.new(fr.outputs[0], lt.inputs[0])
        masks.append(lt.outputs[0])
    mx = nodes.new('ShaderNodeMath')
    mx.operation = 'MAXIMUM'
    links.new(masks[0], mx.inputs[0])
    links.new(masks[1], mx.inputs[1])
    links.new(mx.outputs[0], bsdf.inputs['Alpha'])
    return mat


def tower_glass(name, tint):
    """Curtain wall with floors and mullions (brick pattern as a mask)."""
    mat = _new(name)
    nodes, links, bsdf = _principled(mat)
    col, fac = _triplanar_brick(nodes, links, 1.6, 3.6, 0.05, 0.0,
                                [tint, tuple(c * 0.8 for c in tint), (0.55, 0.55, 0.55)])
    links.new(col, bsdf.inputs['Base Color'])
    inv = nodes.new('ShaderNodeMath')
    inv.operation = 'SUBTRACT'
    inv.inputs[0].default_value = 1.0
    links.new(fac, inv.inputs[1])
    links.new(inv.outputs[0], bsdf.inputs['Metallic'])
    bsdf.inputs['Roughness'].default_value = 0.12
    return mat
