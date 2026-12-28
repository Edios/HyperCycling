# Importing workouts

HyperCycling reads `.zwo`, `.erg` and `.mrc` files of up to 2 MB. In **Workouts** press **Import file**, choose a file, read the notes and press **Open in editor**. Save it there and it appears under **Mine**.

## .zwo

An XML file. Times are in seconds and power is a fraction of FTP: `0.75` is 75 %.

```xml
<workout_file>
  <name>Sweet spot 2x10</name>
  <workout>
    <Warmup Duration="600" PowerLow="0.45" PowerHigh="0.75"/>
    <IntervalsT Repeat="2" OnDuration="600" OnPower="0.90" OffDuration="300" OffPower="0.55"/>
    <SteadyState Duration="300" Power="0.60" Cadence="90">
      <textevent timeoffset="0" message="Spin easy"/>
    </SteadyState>
    <Cooldown Duration="300" PowerLow="0.70" PowerHigh="0.40"/>
  </workout>
</workout_file>
```

| Element                      | Imported as                                    |
| ---------------------------- | ---------------------------------------------- |
| `SteadyState`                | steady block                                   |
| `Warmup`, `Cooldown`, `Ramp` | ramp (steady when both ends are equal)         |
| `IntervalsT`                 | repeat of two steady blocks, on and off        |
| `FreeRide`                   | steady block at 60 % FTP, labelled "Free ride" |
| `MaxEffort`                  | steady block at effort 10                      |
| `textevent`                  | on-screen cue (the first one in each block)    |
| `Cadence`, `CadenceResting`  | cadence of the block / of the off part         |

`name` and `description` are read; other header fields are ignored.

## .erg and .mrc

Text files with `minutes value` pairs. Two equal values make a steady block, two different ones a ramp. `.mrc` values are percent of FTP. `.erg` values are watts: the FTP comes from the `FTP=` line, or the app asks you for one.

## Effort levels

Each block keeps its exact %FTP and gets the nearest effort level (a tie goes up). The defaults, which you can change in **Settings → Profile**:

| Level | 1   | 2   | 3   | 4   | 5   | 6   | 7   | 8   | 9   | 10  |
| ----- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| % FTP | 45  | 55  | 62  | 70  | 78  | 85  | 92  | 100 | 112 | 130 |

## What is skipped or changed

- Skipped with a note: unknown elements, blocks with no length or power, and `.zwo` power above 3.0 (it looks like watts).
- Adjusted: intensity to 20-200 % FTP, cadence to 30-150 rpm, a block to 4 hours, repeats to 50.
- Rejected: more than 2000 segments after counting every repetition, malformed XML, a `DOCTYPE` or entity declarations, no `<workout_file>` root.
- Music is not part of these formats.

Check the licence of a file you downloaded before you share it.
