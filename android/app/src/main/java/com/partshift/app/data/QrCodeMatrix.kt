package com.partshift.app.data

/**
 * Pure-Kotlin ISO/IEC 18004 QR Code matrix generator (Byte mode, EC Level L, Versions 1..10).
 * Produces an N x N boolean grid (true = dark module) suitable for scanning attendance QR payloads.
 */
object QrCodeMatrix {
    private data class VersionSpec(
        val version: Int,
        val totalDataCodewords: Int,
        val ecPerBlock: Int,
        val group1Blocks: Int,
        val group1DataCodewords: Int,
        val group2Blocks: Int,
        val group2DataCodewords: Int,
        val alignmentCenters: IntArray,
    ) {
        val size: Int get() = version * 4 + 17
        val countBits: Int get() = if (version <= 9) 8 else 16
        val maxBytes: Int get() = (totalDataCodewords * 8 - 4 - countBits) / 8
    }

    private val VERSIONS = listOf(
        VersionSpec(1, 19, 7, 1, 19, 0, 0, intArrayOf()),
        VersionSpec(2, 34, 10, 1, 34, 0, 0, intArrayOf(6, 18)),
        VersionSpec(3, 55, 15, 1, 55, 0, 0, intArrayOf(6, 22)),
        VersionSpec(4, 80, 20, 1, 80, 0, 0, intArrayOf(6, 26)),
        VersionSpec(5, 108, 26, 1, 108, 0, 0, intArrayOf(6, 30)),
        VersionSpec(6, 136, 18, 2, 68, 0, 0, intArrayOf(6, 34)),
        VersionSpec(7, 156, 20, 2, 78, 0, 0, intArrayOf(6, 22, 38)),
        VersionSpec(8, 194, 24, 2, 97, 0, 0, intArrayOf(6, 24, 42)),
        VersionSpec(9, 232, 30, 2, 116, 0, 0, intArrayOf(6, 26, 46)),
        VersionSpec(10, 274, 18, 2, 68, 2, 69, intArrayOf(6, 28, 50)),
    )

    private val GF_EXP = IntArray(512)
    private val GF_LOG = IntArray(256)

    init {
        var x = 1
        for (i in 0 until 255) {
            GF_EXP[i] = x
            GF_LOG[x] = i
            x = x shl 1
            if ((x and 0x100) != 0) {
                x = x xor 0x11D
            }
        }
        for (i in 255 until 512) {
            GF_EXP[i] = GF_EXP[i - 255]
        }
    }

    private fun gfMul(a: Int, b: Int): Int {
        if (a == 0 || b == 0) return 0
        return GF_EXP[GF_LOG[a] + GF_LOG[b]]
    }

    private fun rsGeneratorPoly(degree: Int): IntArray {
        var poly = intArrayOf(1)
        for (i in 0 until degree) {
            val next = IntArray(poly.size + 1)
            val factor = GF_EXP[i]
            for (j in poly.indices) {
                next[j] = next[j] xor poly[j]
                next[j + 1] = next[j + 1] xor gfMul(poly[j], factor)
            }
            poly = next
        }
        return poly
    }

    private fun rsComputeEc(data: IntArray, ecCount: Int): IntArray {
        val gen = rsGeneratorPoly(ecCount)
        val rem = IntArray(ecCount)
        for (byteVal in data) {
            val factor = byteVal xor rem[0]
            System.arraycopy(rem, 1, rem, 0, ecCount - 1)
            rem[ecCount - 1] = 0
            for (j in 0 until ecCount) {
                rem[j] = rem[j] xor gfMul(gen[j + 1], factor)
            }
        }
        return rem
    }

    fun encode(text: String): Array<BooleanArray> {
        val bytes = text.toByteArray(Charsets.UTF_8)
        val spec = VERSIONS.firstOrNull { bytes.size <= it.maxBytes }
            ?: throw IllegalArgumentException("QR payload too long (${bytes.size} bytes)")

        val bits = ArrayList<Int>(spec.totalDataCodewords * 8)
        fun pushBits(value: Int, count: Int) {
            for (i in (count - 1) downTo 0) {
                bits.add((value ushr i) and 1)
            }
        }

        // Byte mode indicator (0100) + length
        pushBits(0b0100, 4)
        pushBits(bytes.size, spec.countBits)
        for (b in bytes) {
            pushBits(b.toInt() and 0xFF, 8)
        }

        val totalBits = spec.totalDataCodewords * 8
        val terminatorBits = minOf(4, totalBits - bits.size)
        pushBits(0, terminatorBits)
        while (bits.size % 8 != 0) {
            bits.add(0)
        }
        var padIndex = 0
        while (bits.size < totalBits) {
            pushBits(if (padIndex % 2 == 0) 0xEC else 0x11, 8)
            padIndex++
        }

        val dataCodewords = IntArray(spec.totalDataCodewords) { idx ->
            var v = 0
            for (b in 0 until 8) {
                v = (v shl 1) or bits[idx * 8 + b]
            }
            v
        }

        // Split into RS blocks & interleave
        val dataBlocks = ArrayList<IntArray>()
        val ecBlocks = ArrayList<IntArray>()
        var offset = 0
        repeat(spec.group1Blocks) {
            val block = dataCodewords.copyOfRange(offset, offset + spec.group1DataCodewords)
            offset += spec.group1DataCodewords
            dataBlocks.add(block)
            ecBlocks.add(rsComputeEc(block, spec.ecPerBlock))
        }
        repeat(spec.group2Blocks) {
            val block = dataCodewords.copyOfRange(offset, offset + spec.group2DataCodewords)
            offset += spec.group2DataCodewords
            dataBlocks.add(block)
            ecBlocks.add(rsComputeEc(block, spec.ecPerBlock))
        }

        val maxDataLen = dataBlocks.maxOf { it.size }
        val finalStream = ArrayList<Int>()
        for (i in 0 until maxDataLen) {
            for (blk in dataBlocks) {
                if (i < blk.size) finalStream.add(blk[i])
            }
        }
        for (i in 0 until spec.ecPerBlock) {
            for (ec in ecBlocks) {
                finalStream.add(ec[i])
            }
        }

        val n = spec.size
        val isFunction = Array(n) { BooleanArray(n) }
        val baseModules = Array(n) { BooleanArray(n) }

        fun setFunc(r: Int, c: Int, dark: Boolean) {
            if (r in 0 until n && c in 0 until n) {
                isFunction[r][c] = true
                baseModules[r][c] = dark
            }
        }

        fun drawFinder(top: Int, left: Int) {
            for (dr in -1..7) {
                for (dc in -1..7) {
                    val r = top + dr
                    val c = left + dc
                    if (r !in 0 until n || c !in 0 until n) continue
                    val inOuter = dr in 0..6 && dc in 0..6
                    val dark = inOuter && (
                        dr == 0 || dr == 6 || dc == 0 || dc == 6 ||
                            (dr in 2..4 && dc in 2..4)
                        )
                    setFunc(r, c, dark)
                }
            }
        }

        drawFinder(0, 0)
        drawFinder(0, n - 7)
        drawFinder(n - 7, 0)

        // Timing patterns
        for (i in 8 until (n - 8)) {
            val dark = i % 2 == 0
            setFunc(6, i, dark)
            setFunc(i, 6, dark)
        }

        // Alignment patterns
        val centers = spec.alignmentCenters
        for (cy in centers) {
            for (cx in centers) {
                if (isFunction[cy][cx]) continue
                for (dr in -2..2) {
                    for (dc in -2..2) {
                        val dark = maxOf(kotlin.math.abs(dr), kotlin.math.abs(dc)) != 1
                        setFunc(cy + dr, cx + dc, dark)
                    }
                }
            }
        }

        // Dark module & reserve format info areas
        setFunc(4 * spec.version + 9, 8, true)
        for (i in 0..8) {
            if (i != 6) {
                setFunc(8, i, false)
                setFunc(i, 8, false)
            }
        }
        for (i in 0 until 8) {
            setFunc(8, n - 1 - i, false)
            if (i < 7) setFunc(n - 1 - i, 8, false)
        }

        // Version info for version >= 7
        if (spec.version >= 7) {
            val verBits = computeVersionBits(spec.version)
            for (i in 0 until 18) {
                val dark = ((verBits ushr i) and 1) != 0
                val a = n - 11 + (i % 3)
                val b = i / 3
                setFunc(a, b, dark)
                setFunc(b, a, dark)
            }
        }

        // Place data bits in zig-zag columns
        var bitIdx = 0
        val totalStreamBits = finalStream.size * 8
        var col = n - 1
        while (col > 0) {
            if (col == 6) col--
            for (vert in 0 until n) {
                val upward = ((col + 1) and 2) == 0
                val r = if (upward) n - 1 - vert else vert
                for (dx in 0..1) {
                    val c = col - dx
                    if (!isFunction[r][c]) {
                        val dark = if (bitIdx < totalStreamBits) {
                            val byteVal = finalStream[bitIdx ushr 3]
                            ((byteVal ushr (7 - (bitIdx and 7))) and 1) != 0
                        } else {
                            false
                        }
                        baseModules[r][c] = dark
                        bitIdx++
                    }
                }
            }
            col -= 2
        }

        // Evaluate 8 masks and pick lowest penalty
        var bestMask = 0
        var bestPenalty = Int.MAX_VALUE
        var bestGrid = baseModules
        for (mask in 0 until 8) {
            val candidate = Array(n) { r ->
                BooleanArray(n) { c ->
                    if (isFunction[r][c]) baseModules[r][c]
                    else baseModules[r][c] xor maskCondition(mask, r, c)
                }
            }
            applyFormatBits(candidate, mask, n)
            val p = penaltyScore(candidate, n)
            if (p < bestPenalty) {
                bestPenalty = p
                bestMask = mask
                bestGrid = candidate
            }
        }
        applyFormatBits(bestGrid, bestMask, n)
        return bestGrid
    }

    private fun maskCondition(mask: Int, r: Int, c: Int): Boolean = when (mask) {
        0 -> (r + c) % 2 == 0
        1 -> r % 2 == 0
        2 -> c % 3 == 0
        3 -> (r + c) % 3 == 0
        4 -> ((r / 2) + (c / 3)) % 2 == 0
        5 -> ((r * c) % 2) + ((r * c) % 3) == 0
        6 -> (((r * c) % 2) + ((r * c) % 3)) % 2 == 0
        else -> (((r + c) % 2) + ((r * c) % 3)) % 2 == 0
    }

    private fun applyFormatBits(grid: Array<BooleanArray>, mask: Int, n: Int) {
        // EC Level L = 01
        val data = (0b01 shl 3) or mask
        var rem = data
        repeat(10) {
            rem = (rem shl 1) xor (((rem ushr 9) and 1) * 0x537)
        }
        val bits = ((data shl 10) or rem) xor 0x5412

        for (i in 0..5) grid[8][i] = ((bits ushr i) and 1) != 0
        grid[8][7] = ((bits ushr 6) and 1) != 0
        grid[8][8] = ((bits ushr 7) and 1) != 0
        grid[7][8] = ((bits ushr 8) and 1) != 0
        for (i in 9 until 15) grid[14 - i][8] = ((bits ushr i) and 1) != 0

        for (i in 0 until 8) grid[8][n - 1 - i] = ((bits ushr i) and 1) != 0
        for (i in 8 until 15) grid[n - 15 + i][8] = ((bits ushr i) and 1) != 0
    }

    private fun computeVersionBits(version: Int): Int {
        var rem = version
        repeat(12) {
            rem = (rem shl 1) xor (((rem ushr 11) and 1) * 0x1F25)
        }
        return (version shl 12) or rem
    }

    private fun penaltyScore(grid: Array<BooleanArray>, n: Int): Int {
        var penalty = 0
        // Rule 1: runs of 5+ same color
        for (r in 0 until n) {
            var runColor = grid[r][0]
            var runLen = 1
            for (c in 1 until n) {
                if (grid[r][c] == runColor) {
                    runLen++
                } else {
                    if (runLen >= 5) penalty += 3 + (runLen - 5)
                    runColor = grid[r][c]
                    runLen = 1
                }
            }
            if (runLen >= 5) penalty += 3 + (runLen - 5)
        }
        for (c in 0 until n) {
            var runColor = grid[0][c]
            var runLen = 1
            for (r in 1 until n) {
                if (grid[r][c] == runColor) {
                    runLen++
                } else {
                    if (runLen >= 5) penalty += 3 + (runLen - 5)
                    runColor = grid[r][c]
                    runLen = 1
                }
            }
            if (runLen >= 5) penalty += 3 + (runLen - 5)
        }
        // Rule 2: 2x2 blocks
        for (r in 0 until (n - 1)) {
            for (c in 0 until (n - 1)) {
                val color = grid[r][c]
                if (grid[r][c + 1] == color && grid[r + 1][c] == color && grid[r + 1][c + 1] == color) {
                    penalty += 3
                }
            }
        }
        // Rule 3: finder-like 1:1:3:1:1 patterns
        fun hasFinderPattern(line: (Int) -> Boolean): Int {
            var count = 0
            for (i in 0..(n - 11)) {
                val matchA = line(i) && !line(i + 1) && line(i + 2) && line(i + 3) && line(i + 4) &&
                    !line(i + 5) && line(i + 6) && !line(i + 7) && !line(i + 8) && !line(i + 9) && !line(i + 10)
                val matchB = !line(i) && !line(i + 1) && !line(i + 2) && !line(i + 3) && line(i + 4) &&
                    !line(i + 5) && line(i + 6) && line(i + 7) && line(i + 8) && !line(i + 9) && line(i + 10)
                if (matchA || matchB) count += 40
            }
            return count
        }
        for (r in 0 until n) penalty += hasFinderPattern { c -> grid[r][c] }
        for (c in 0 until n) penalty += hasFinderPattern { r -> grid[r][c] }
        // Rule 4: dark ratio
        var darkCount = 0
        for (r in 0 until n) for (c in 0 until n) if (grid[r][c]) darkCount++
        val total = n * n
        val k = kotlin.math.abs(darkCount * 20 - total * 10) / total
        penalty += k * 10
        return penalty
    }
}
