# Changelog

## 0.1.3 (Unreleased)

> [!TIP]
> **New:** Opt-in elevated hardware, firmware, and system snapshot collection via native OS permission prompts (`getElevatedSnapshot()`), with zero new npm dependencies.

### Newly Added APIs & Exports

```diff
+ GoSeek.prototype.getElevatedSnapshot(options?)
+ GoSeek.prototype.clearElevatedCache()
+ ELEVATED_SECTIONS  // ["system", "bios", "motherboard", "cpu", "memory", "gpu", "disks", "usb", "pci", "thermal"]
+ capabilities.elevatedSnapshot  // boolean (true on win32, darwin, linux)
+ metadata.elevated              // true on elevated snapshot results
+ GoSeekError codes: "PERMISSION_DENIED" | "UNSUPPORTED_PLATFORM" | "ELEVATED_COLLECTION_FAILED"
+ TypeScript type: ElevatedSnapshotOptions
```

### Newly Added Options (`getElevatedSnapshot(options?)`)

```diff
+ options.sections      string[]                         Default: ELEVATED_SECTIONS
+ options.confirm       () => boolean | Promise<boolean> Optional consent hook before OS prompt
+ options.reason        string                           Custom dialog prompt text (macOS osascript)
+ options.timeout       number                           Default: 120000 ms
+ options.cache         boolean                          Default: true (in-memory per section set)
+ options.forceRefresh  boolean                          Default: false
```

### Accessible Parameters from Newly Added Elevated Sections

```diff
+ system       Windows: caption, version, buildNumber, osArchitecture, hostname, manufacturer, model, lastBootUpTime
+              Linux: /etc/os-release key/values + uname
+              macOS: sw_vers key/values + model
+ bios         Windows: Manufacturer, Name, SMBIOSBIOSVersion, SerialNumber, ReleaseDate
+              Linux: bios_vendor, bios_version, bios_date, bios_release
+              macOS: SPHardwareDataType JSON
+ motherboard  Windows: Manufacturer, Product, Version, SerialNumber
+              Linux: board_vendor, board_name, board_version, board_serial, board_asset_tag, product_name, product_serial, product_uuid
+              macOS: SPHardwareDataType JSON
+ cpu          Windows: Name, Manufacturer, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed, CurrentClockSpeed, ProcessorId
+              Linux: /proc/cpuinfo
+              macOS: brand, physicalCores, logicalCores
+ memory       Windows: Manufacturer, PartNumber, SerialNumber, Capacity, Speed, DeviceLocator
+              Linux: dmidecode -t memory (fallback: /proc/meminfo)
+              macOS: SPMemoryDataType JSON
+ gpu          Windows: Name, AdapterCompatibility, DriverVersion, AdapterRAM, VideoProcessor, Status
+              Linux: lspci -mm (VGA/3D/Display)
+              macOS: SPDisplaysDataType JSON
+ disks        Windows: Model, Manufacturer, SerialNumber, Size, InterfaceType, MediaType
+              Linux: lsblk -J (NAME, SIZE, MODEL, SERIAL, TYPE, MOUNTPOINT, TRAN) or /proc/partitions
+              macOS: SPStorageDataType JSON
+ usb          Windows: FriendlyName, Manufacturer, InstanceId, Status
+              Linux: lsusb
+              macOS: SPUSBDataType JSON
+ pci          Windows: FriendlyName, Class, Manufacturer, InstanceId, Status
+              Linux: lspci -mm
+              macOS: SPPCIDataType JSON
+ thermal      Windows: instanceName, temperatureC
+              Linux: /sys/class/thermal/thermal_zone* type/temp
+              macOS: powermetrics --samplers thermal (best-effort)
```

### Documentation & Safety

```diff
+ Added section "3a. Opt-in elevated snapshot — getElevatedSnapshot(options?)" to README.md
+ Added "Disclaimer and responsible use" section to README.md
+ Added elevatedSnapshot and clearElevatedCache() documentation to README.md
+ Added unit tests in tests/elevated.test.js
```

> [!IMPORTANT]
> Go-Seek never requests elevated permissions during `npm install`, on import, or during standard collector calls. Temporary scripts/output are removed in `finally`, and credentials are never stored.

## 0.1.0
- Initial public API foundation.
- OS, CPU, memory, motherboard, BIOS, GPU, disk, network, USB and PCI collectors.
- Best-effort snapshot collection and polling monitor.
- Browser-safe limited information adapter.

- Added manually maintained TypeScript declarations to avoid automatic DTS parsing of JavaScript sources.
