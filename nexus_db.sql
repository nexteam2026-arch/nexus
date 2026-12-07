-- --------------------------------------------------------
-- Host:                         127.0.0.1
-- Server version:               12.3.2-MariaDB - MariaDB Server
-- Server OS:                    Win64
-- HeidiSQL Version:             12.17.0.7270
-- --------------------------------------------------------

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET NAMES utf8 */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

-- Dumping structure for table nexus_db.attendance_logs
CREATE TABLE IF NOT EXISTS `attendance_logs` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `uid` varchar(64) NOT NULL,
  `name` varchar(120) DEFAULT NULL,
  `event_type` enum('Entry','Exit') NOT NULL,
  `recorded_at` timestamp NULL DEFAULT current_timestamp(),
  `employee_ref` bigint(20) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_attendance_employee` (`employee_ref`),
  CONSTRAINT `fk_attendance_employee` FOREIGN KEY (`employee_ref`) REFERENCES `employees` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=82 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table nexus_db.attendance_logs: ~81 rows (approximately)
INSERT INTO `attendance_logs` (`id`, `uid`, `name`, `event_type`, `recorded_at`, `employee_ref`) VALUES
	(1, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-29 10:10:40', 6),
	(2, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-29 10:10:53', 6),
	(3, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-29 10:11:09', 6),
	(4, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-29 10:11:14', 6),
	(5, '99180807', 'Kruthart', 'Entry', '2026-11-30 12:48:49', 9),
	(6, '99180807', 'Kruthart', 'Exit', '2026-11-30 12:49:18', 9),
	(7, '99180807', 'Kruthart', 'Entry', '2026-11-30 13:30:09', 9),
	(8, '99180807', 'Kruthart', 'Exit', '2026-11-30 13:31:48', 9),
	(9, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-30 13:31:55', 7),
	(10, '41A69B55', 'Shlok', 'Entry', '2026-11-30 13:32:27', 8),
	(11, '41A69B55', 'Shlok', 'Exit', '2026-11-30 13:33:13', 8),
	(12, '41A69B55', 'Shlok', 'Entry', '2026-11-30 13:33:22', 8),
	(13, '41A69B55', 'Shlok', 'Exit', '2026-11-30 13:33:37', 8),
	(14, '41A69B55', 'Shlok', 'Entry', '2026-11-30 13:33:57', 8),
	(15, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-30 13:34:10', 7),
	(16, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-30 13:34:15', 7),
	(17, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-30 13:34:20', 7),
	(18, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-30 13:34:25', 7),
	(19, '41A69B55', 'Shlok', 'Exit', '2026-11-30 13:34:31', 8),
	(20, '41A69B55', 'Shlok', 'Entry', '2026-11-30 13:34:39', 8),
	(21, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-30 17:29:14', 7),
	(22, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-30 17:29:27', 7),
	(23, '41A69B55', 'Shlok', 'Exit', '2026-11-30 17:29:35', 8),
	(24, '99180807', 'Kruthart', 'Entry', '2026-11-30 17:29:40', 9),
	(25, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-30 17:30:37', 7),
	(26, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-30 17:31:52', 7),
	(27, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-30 17:33:43', 7),
	(28, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-30 17:33:48', 7),
	(29, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-30 17:34:24', 7),
	(30, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-30 17:35:45', 7),
	(31, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-30 17:39:08', 7),
	(32, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-30 17:44:06', 7),
	(33, '99180807', 'Kruthart', 'Exit', '2026-11-30 17:44:16', 9),
	(34, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-30 17:44:28', 7),
	(35, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-30 17:45:14', 7),
	(36, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-30 17:52:18', 7),
	(37, 'ACCC2107', 'Amar Naik', 'Entry', '2026-11-30 17:53:05', 7),
	(38, 'ACCC2107', 'Amar Naik', 'Exit', '2026-11-30 17:55:24', 7),
	(39, 'B92DC806', 'Amar Naik', 'Entry', '2026-11-30 18:06:22', 11),
	(40, 'B92DC806', 'Amar Naik', 'Exit', '2026-11-30 18:06:25', 11),
	(41, 'B92DC806', 'Amar Naik', 'Entry', '2026-12-01 06:50:07', 11),
	(42, 'B92DC806', 'Amar Naik', 'Exit', '2026-12-01 06:50:17', 11),
	(43, 'B92DC806', 'Amar Naik', 'Entry', '2026-12-01 07:36:47', 11),
	(44, 'B92DC806', 'Amar Naik', 'Exit', '2026-12-01 07:42:15', 11),
	(45, 'B92DC806', 'Amar Naik', 'Entry', '2026-12-01 07:51:14', 11),
	(46, 'ACCC2107', 'Ivo', 'Entry', '2026-12-01 09:25:23', 12),
	(47, 'ACCC2107', 'Ivo', 'Exit', '2026-12-01 09:25:29', 12),
	(48, 'ACCC2107', 'Ivo', 'Entry', '2026-12-01 10:01:40', 12),
	(49, 'ACCC2107', 'Ivo', 'Exit', '2026-12-01 10:01:51', 12),
	(50, 'ACCC2107', 'Ivo', 'Entry', '2026-12-01 10:03:08', 12),
	(51, 'ACCC2107', 'Ivo', 'Exit', '2026-12-01 10:03:57', 12),
	(52, 'ACCC2107', 'Ivo', 'Entry', '2026-12-01 10:55:21', 12),
	(53, 'ACCC2107', 'Ivo', 'Exit', '2026-12-01 10:55:24', 12),
	(54, 'B92DC806', 'Amar Naik', 'Exit', '2026-12-01 13:04:25', 11),
	(55, 'ACCC2107', 'Ivo', 'Entry', '2026-12-01 13:04:30', 12),
	(56, 'B92DC806', 'Amar Naik', 'Entry', '2026-12-04 10:14:36', 11),
	(57, 'B92DC806', 'Amar Naik', 'Exit', '2026-12-04 10:14:40', 11),
	(58, 'B92DC806', 'Amar Naik', 'Entry', '2026-12-04 10:14:49', 11),
	(59, 'ACCC2107', 'Ivo', 'Exit', '2026-12-04 10:14:56', 12),
	(60, 'ACCC2107', 'Ivo', 'Entry', '2026-12-04 10:15:00', 12),
	(61, 'B92DC806', 'Amar Naik', 'Exit', '2026-12-04 11:28:05', 11),
	(62, 'ACCC2107', 'Ivo', 'Exit', '2026-12-04 11:28:08', 12),
	(63, 'ACCC2107', 'Ivo', 'Entry', '2026-12-04 11:37:39', 12),
	(64, 'ACCC2107', 'Ivo', 'Exit', '2026-12-04 11:42:15', 12),
	(65, 'B92DC806', 'Amar Naik', 'Entry', '2026-12-04 11:42:39', 11),
	(66, 'B92DC806', 'Amar Naik', 'Exit', '2026-12-04 11:48:04', 11),
	(67, 'B92DC806', 'Amar Naik', 'Entry', '2026-12-04 11:55:34', 11),
	(68, 'ACCC2107', 'Ivo', 'Entry', '2026-12-04 11:55:37', 12),
	(69, '99180807', 'aven', 'Entry', '2026-12-04 11:57:42', 13),
	(70, 'ACCC2107', 'Ivo', 'Exit', '2026-12-04 12:03:35', 12),
	(71, 'ACCC2107', 'Ivo', 'Entry', '2026-12-04 12:06:48', 12),
	(72, 'ACCC2107', 'Ivo', 'Exit', '2026-12-04 12:11:52', 12),
	(73, 'ACCC2107', 'Ivo', 'Entry', '2026-12-04 12:25:16', 12),
	(74, 'ACCC2107', 'Ivo', 'Exit', '2026-12-04 12:37:24', 12),
	(75, 'ACCC2107', 'Ivo', 'Entry', '2026-12-04 12:49:14', 12),
	(76, 'ACCC2107', 'Ivo', 'Exit', '2026-12-04 12:49:41', 12),
	(77, 'ACCC2107', 'Ivo', 'Entry', '2026-12-04 12:56:19', 12),
	(78, 'ACCC2107', 'Ivo', 'Exit', '2026-12-04 13:08:15', 12),
	(79, 'ACCC2107', 'Ivo', 'Entry', '2026-12-04 13:10:08', 12),
	(80, '99180807', 'aven', 'Exit', '2026-12-07 10:40:17', 13),
	(81, 'ACCC2107', 'Ivo', 'Exit', '2026-12-07 12:32:19', 12);

-- Dumping structure for table nexus_db.employees
CREATE TABLE IF NOT EXISTS `employees` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `employee_id` varchar(20) NOT NULL,
  `name` varchar(120) NOT NULL,
  `uid` varchar(64) DEFAULT NULL,
  `is_active` tinyint(1) DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `removed_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `employee_id` (`employee_id`),
  UNIQUE KEY `uid` (`uid`)
) ENGINE=InnoDB AUTO_INCREMENT=14 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table nexus_db.employees: ~8 rows (approximately)
INSERT INTO `employees` (`id`, `employee_id`, `name`, `uid`, `is_active`, `created_at`, `removed_at`) VALUES
	(6, 'EMP-00001', 'Amar Naik', NULL, 0, '2026-11-29 10:10:23', '2026-11-29 10:12:37'),
	(7, 'EMP-00002', 'Amar Naik', NULL, 0, '2026-11-30 12:47:38', '2026-11-30 17:55:34'),
	(8, 'EMP-00003', 'Shlok', NULL, 0, '2026-11-30 12:48:14', '2026-11-30 17:55:42'),
	(9, 'EMP-00004', 'Kruthart', NULL, 0, '2026-11-30 12:48:37', '2026-11-30 17:55:55'),
	(10, 'EMP-00005', 'Shane', NULL, 0, '2026-11-30 17:52:52', '2026-11-30 17:55:46'),
	(11, 'EMP-00006', 'Amar Naik', 'B92DC806', 1, '2026-11-30 18:05:22', NULL),
	(12, 'EMP-00007', 'Ivo', 'ACCC2107', 1, '2026-12-01 09:25:07', NULL),
	(13, 'EMP-00008', 'aven', '99180807', 1, '2026-12-04 11:57:36', NULL);

-- Dumping structure for table nexus_db.hazard_alerts
CREATE TABLE IF NOT EXISTS `hazard_alerts` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `level` varchar(24) DEFAULT 'critical',
  `message` varchar(255) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=165 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table nexus_db.hazard_alerts: ~164 rows (approximately)
INSERT INTO `hazard_alerts` (`id`, `level`, `message`, `created_at`) VALUES
	(1, 'critical', 'Fire detected by NEXUS', '2026-11-30 12:36:58'),
	(2, 'critical', 'Fire detected by NEXUS', '2026-11-30 12:37:08'),
	(3, 'critical', 'Gas detected by NEXUS', '2026-11-30 12:37:18'),
	(4, 'critical', 'Gas detected by NEXUS', '2026-11-30 12:38:49'),
	(5, 'critical', 'Fire detected by NEXUS', '2026-11-30 12:39:08'),
	(6, 'critical', 'Fire detected by NEXUS', '2026-11-30 12:39:10'),
	(7, 'critical', 'Fire detected by NEXUS', '2026-11-30 12:39:12'),
	(8, 'critical', 'Gas detected by NEXUS', '2026-11-30 12:43:38'),
	(9, 'critical', 'Fire detected by NEXUS', '2026-11-30 12:43:57'),
	(10, 'critical', 'Fire detected by NEXUS', '2026-11-30 12:44:54'),
	(11, 'critical', 'Fire detected by NEXUS', '2026-11-30 12:44:58'),
	(12, 'critical', 'Fire detected by NEXUS', '2026-11-30 12:45:00'),
	(13, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:16:51'),
	(14, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:16:53'),
	(15, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:17:22'),
	(16, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:18:01'),
	(17, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:18:11'),
	(18, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:19:07'),
	(19, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:19:19'),
	(20, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:19:43'),
	(21, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:20:18'),
	(22, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:20:20'),
	(23, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:22:18'),
	(24, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:22:22'),
	(25, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:22:29'),
	(26, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:23:48'),
	(27, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:25:13'),
	(28, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:25:28'),
	(29, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:30:45'),
	(30, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:30:54'),
	(31, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:34:30'),
	(32, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:44:37'),
	(33, 'critical', 'Gas detected by NEXUS', '2026-11-30 17:44:57'),
	(34, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:45:10'),
	(35, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:45:24'),
	(36, 'critical', 'Gas detected by NEXUS', '2026-11-30 17:45:32'),
	(37, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:45:34'),
	(38, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:45:40'),
	(39, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:45:46'),
	(40, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:48:43'),
	(41, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:48:52'),
	(42, 'critical', 'Gas detected by NEXUS', '2026-11-30 17:51:02'),
	(43, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:51:08'),
	(44, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:51:45'),
	(45, 'critical', 'Fire detected by NEXUS', '2026-11-30 17:52:01'),
	(46, 'critical', 'Fire detected by NEXUS', '2026-11-30 18:02:19'),
	(47, 'critical', 'Fire detected by NEXUS', '2026-11-30 18:02:38'),
	(48, 'critical', 'Fire detected by NEXUS', '2026-11-30 18:02:46'),
	(49, 'critical', 'Gas detected by NEXUS', '2026-11-30 18:03:18'),
	(50, 'critical', 'Fire detected by NEXUS', '2026-11-30 18:03:24'),
	(51, 'critical', 'Fire detected by NEXUS', '2026-11-30 18:05:48'),
	(52, 'critical', 'Fire detected by NEXUS', '2026-11-30 18:05:54'),
	(53, 'critical', 'Gas detected by NEXUS', '2026-11-30 18:06:02'),
	(54, 'critical', 'Fire detected by NEXUS', '2026-11-30 18:06:08'),
	(55, 'critical', 'Fire detected by NEXUS', '2026-11-30 18:06:10'),
	(56, 'critical', 'Fire detected by NEXUS', '2026-12-01 06:43:16'),
	(57, 'critical', 'Fire detected by NEXUS', '2026-12-01 06:44:31'),
	(58, 'critical', 'Fire detected by NEXUS', '2026-12-01 06:44:55'),
	(59, 'critical', 'Fire detected by NEXUS', '2026-12-01 06:47:17'),
	(60, 'critical', 'Gas detected by NEXUS', '2026-12-01 06:47:49'),
	(61, 'critical', 'Fire detected by NEXUS', '2026-12-01 06:48:40'),
	(62, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:34:24'),
	(63, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:34:28'),
	(64, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:34:34'),
	(65, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:34:40'),
	(66, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:34:42'),
	(67, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:34:54'),
	(68, 'critical', 'Gas detected by NEXUS', '2026-12-01 07:35:10'),
	(69, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:35:41'),
	(70, 'critical', 'Gas detected by NEXUS', '2026-12-01 07:35:47'),
	(71, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:40:45'),
	(72, 'critical', 'Gas detected by NEXUS', '2026-12-01 07:41:34'),
	(73, 'critical', 'Gas detected by NEXUS', '2026-12-01 07:41:46'),
	(74, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:43:33'),
	(75, 'critical', 'Gas detected by NEXUS', '2026-12-01 07:43:35'),
	(76, 'critical', 'Multiple hazards detected: Fire and Gas', '2026-12-01 07:43:38'),
	(77, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:44:14'),
	(78, 'critical', 'Gas detected by NEXUS', '2026-12-01 07:44:16'),
	(79, 'critical', 'Multiple hazards detected: Fire and Gas', '2026-12-01 07:44:18'),
	(80, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:50:01'),
	(81, 'critical', 'Gas detected by NEXUS', '2026-12-01 07:50:48'),
	(82, 'critical', 'Fire detected by NEXUS', '2026-12-01 07:50:56'),
	(83, 'critical', 'Multiple hazards detected: Fire and Gas', '2026-12-01 07:50:58'),
	(84, 'critical', 'Fire detected by NEXUS', '2026-12-01 09:25:46'),
	(85, 'critical', 'Gas detected by NEXUS', '2026-12-01 09:25:52'),
	(86, 'critical', 'Fire detected by NEXUS', '2026-12-01 10:00:53'),
	(87, 'critical', 'Gas detected by NEXUS', '2026-12-01 10:01:23'),
	(88, 'critical', 'Fire detected by NEXUS', '2026-12-01 10:02:34'),
	(89, 'critical', 'Fire detected by NEXUS', '2026-12-01 10:02:47'),
	(90, 'critical', 'Fire detected by NEXUS', '2026-12-01 10:54:38'),
	(91, 'critical', 'Gas detected by NEXUS', '2026-12-01 10:55:17'),
	(92, 'critical', 'Fire detected by NEXUS', '2026-12-01 11:04:49'),
	(93, 'critical', 'Gas detected by NEXUS', '2026-12-01 11:04:52'),
	(94, 'critical', 'Fire detected by NEXUS', '2026-12-01 11:04:55'),
	(95, 'critical', 'Multiple hazards detected: Fire and Gas', '2026-12-01 11:04:57'),
	(96, 'critical', 'Gas detected by NEXUS', '2026-12-01 11:09:24'),
	(97, 'critical', 'Fire detected by NEXUS', '2026-12-01 11:11:55'),
	(98, 'critical', 'Fire detected by NEXUS', '2026-12-01 11:12:01'),
	(99, 'critical', 'Gas detected by NEXUS', '2026-12-01 11:12:07'),
	(100, 'critical', 'Fire detected by NEXUS', '2026-12-01 11:12:14'),
	(101, 'critical', 'Gas detected by NEXUS', '2026-12-01 11:12:18'),
	(102, 'critical', 'Fire detected by NEXUS', '2026-12-01 11:12:19'),
	(103, 'critical', 'Multiple hazards detected: Fire and Gas', '2026-12-01 11:12:22'),
	(104, 'critical', 'Fire detected by NEXUS', '2026-12-01 11:21:14'),
	(105, 'critical', 'Gas detected by NEXUS', '2026-12-01 11:21:22'),
	(106, 'critical', 'Gas detected by NEXUS', '2026-12-01 11:21:28'),
	(107, 'critical', 'Fire detected by NEXUS', '2026-12-01 11:21:30'),
	(108, 'critical', 'Multiple hazards detected: Fire and Gas', '2026-12-01 11:21:32'),
	(109, 'critical', 'Fire detected by NEXUS', '2026-12-01 12:53:52'),
	(110, 'critical', 'Gas detected by NEXUS', '2026-12-01 12:54:08'),
	(111, 'critical', 'Fire detected by NEXUS', '2026-12-01 12:54:10'),
	(112, 'critical', 'Multiple hazards detected: Fire and Gas', '2026-12-01 12:54:12'),
	(113, 'critical', 'Fire detected by NEXUS', '2026-12-01 12:55:09'),
	(114, 'critical', 'Gas detected by NEXUS', '2026-12-01 12:55:17'),
	(115, 'critical', 'Fire detected by NEXUS', '2026-12-01 12:55:19'),
	(116, 'critical', 'Multiple hazards detected: Fire and Gas', '2026-12-01 12:55:21'),
	(117, 'critical', 'Fire detected by NEXUS', '2026-12-01 12:55:27'),
	(118, 'critical', 'Fire detected by NEXUS', '2026-12-01 12:55:33'),
	(119, 'critical', 'Gas detected by NEXUS', '2026-12-01 12:58:24'),
	(120, 'critical', 'Gas detected by NEXUS', '2026-12-01 12:59:45'),
	(121, 'critical', 'Gas detected by NEXUS', '2026-12-01 12:59:55'),
	(122, 'critical', 'Fire detected by NEXUS', '2026-12-01 12:59:57'),
	(123, 'critical', 'Multiple hazards detected: Fire and Gas', '2026-12-01 12:59:59'),
	(124, 'critical', 'Fire detected by NEXUS', '2026-12-01 13:01:20'),
	(125, 'critical', 'Fire detected by NEXUS', '2026-12-01 13:01:28'),
	(126, 'critical', 'Gas detected by NEXUS', '2026-12-01 13:01:48'),
	(127, 'critical', 'Fire detected by NEXUS', '2026-12-01 13:03:40'),
	(128, 'critical', 'Gas detected by NEXUS', '2026-12-01 13:03:44'),
	(129, 'critical', 'Fire detected by NEXUS', '2026-12-01 13:03:46'),
	(130, 'critical', 'Multiple hazards detected: Fire and Gas', '2026-12-01 13:03:48'),
	(131, 'critical', 'Fire detected by NEXUS', '2026-12-01 13:04:16'),
	(132, 'critical', 'Fire detected by NEXUS', '2026-12-02 09:55:22'),
	(133, 'critical', 'Fire detected by NEXUS', '2026-12-02 09:56:19'),
	(134, 'critical', 'Fire detected by NEXUS', '2026-12-04 09:56:33'),
	(135, 'critical', 'Gas detected by NEXUS', '2026-12-04 09:56:45'),
	(136, 'critical', 'Fire detected by NEXUS', '2026-12-04 09:56:53'),
	(137, 'critical', 'Fire detected by NEXUS', '2026-12-04 09:57:01'),
	(138, 'critical', 'Fire detected by NEXUS', '2026-12-04 10:13:46'),
	(139, 'critical', 'Gas detected by NEXUS', '2026-12-04 10:13:54'),
	(140, 'critical', 'Fire detected by NEXUS', '2026-12-04 11:28:01'),
	(141, 'critical', 'Gas detected by NEXUS', '2026-12-04 11:28:44'),
	(142, 'critical', 'Fire detected by NEXUS', '2026-12-04 11:28:52'),
	(143, 'critical', 'Fire detected by NEXUS', '2026-12-04 11:42:25'),
	(144, 'critical', 'Fire detected by NEXUS', '2026-12-04 11:48:09'),
	(145, 'critical', 'Gas detected by NEXUS', '2026-12-04 11:48:17'),
	(146, 'critical', 'Fire detected by NEXUS', '2026-12-04 11:55:32'),
	(147, 'critical', 'Fire detected by NEXUS', '2026-12-04 12:03:40'),
	(148, 'critical', 'Fire detected by NEXUS', '2026-12-04 12:06:59'),
	(149, 'critical', 'Fire detected by NEXUS', '2026-12-04 12:11:57'),
	(150, 'critical', 'Fire detected by NEXUS', '2026-12-04 12:25:22'),
	(151, 'critical', 'Fire detected by NEXUS', '2026-12-04 12:37:28'),
	(152, 'critical', 'Fire detected by NEXUS', '2026-12-04 12:49:21'),
	(153, 'critical', 'Fire detected by NEXUS', '2026-12-04 12:49:39'),
	(154, 'critical', 'Fire detected by NEXUS', '2026-12-04 12:56:24'),
	(155, 'critical', 'Fire detected by NEXUS', '2026-12-04 13:01:55'),
	(156, 'critical', 'Fire detected by NEXUS', '2026-12-04 13:10:15'),
	(157, 'critical', 'Fire detected by NEXUS', '2026-12-04 13:11:15'),
	(158, 'critical', 'Fire detected by NEXUS', '2026-12-05 13:48:26'),
	(159, 'critical', 'Fire detected by NEXUS', '2026-12-07 11:07:46'),
	(160, 'critical', 'Fire detected by NEXUS', '2026-12-07 11:07:55'),
	(161, 'critical', 'Fire detected by NEXUS', '2026-12-07 11:08:14'),
	(162, 'critical', 'Fire detected by NEXUS', '2026-12-07 11:08:36'),
	(163, 'critical', 'Gas detected by NEXUS', '2026-12-07 11:08:45'),
	(164, 'critical', 'Fire detected by NEXUS', '2026-12-07 11:28:56');

-- Dumping structure for table nexus_db.robots
CREATE TABLE IF NOT EXISTS `robots` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nex_id` varchar(20) NOT NULL,
  `mode` enum('Home','Office') NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nex_id` (`nex_id`),
  CONSTRAINT `fk_robot_user` FOREIGN KEY (`nex_id`) REFERENCES `users` (`nex_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table nexus_db.robots: ~3 rows (approximately)
INSERT INTO `robots` (`id`, `nex_id`, `mode`) VALUES
	(1, 'NEX-001', 'Home'),
	(2, 'NEX-002', 'Office'),
	(6, 'NEX-003', 'Office');

-- Dumping structure for table nexus_db.technicians
CREATE TABLE IF NOT EXISTS `technicians` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(100) NOT NULL,
  `password` varchar(255) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table nexus_db.technicians: ~1 rows (approximately)
INSERT INTO `technicians` (`id`, `username`, `password`, `created_at`) VALUES
	(1, 'technician01', '$2b$12$TBjTlbJzJZruicX20AKd3.Gk/2kdIVJMKtDblMIQv9RfwE1roPx3q', '2026-12-05 17:18:05');

-- Dumping structure for table nexus_db.telemetry_logs
CREATE TABLE IF NOT EXISTS `telemetry_logs` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `mode` varchar(32) DEFAULT 'house',
  `battery` decimal(5,2) DEFAULT NULL,
  `gas` int(11) DEFAULT NULL,
  `flame` tinyint(1) DEFAULT 0,
  `distance` decimal(6,2) DEFAULT NULL,
  `robot_state` varchar(32) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table nexus_db.telemetry_logs: ~0 rows (approximately)

-- Dumping structure for table nexus_db.users
CREATE TABLE IF NOT EXISTS `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nex_id` varchar(20) NOT NULL,
  `username` varchar(100) NOT NULL,
  `password` varchar(255) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nex_id` (`nex_id`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table nexus_db.users: ~3 rows (approximately)
INSERT INTO `users` (`id`, `nex_id`, `username`, `password`) VALUES
	(1, 'NEX-001', 'homeuser', '$2b$10$3yHy/4G/NMNauFL/38GrqOBEbkJnnrENv/J0TQhcbP9059SLfPIwO'),
	(2, 'NEX-002', 'officeuser', '$2b$10$CufGOq9mcgcd4icXfLmO2Ot5wXwHaLo1wlUj7djjABpLr94zbzFGO'),
	(7, 'NEX-003', 'Dilip', '$2b$12$kVwttOh85kd594/yBx6vY.YXjw39bGSsdJoi86Pzm/aQEZ2Jlkrle');

/*!40103 SET TIME_ZONE=IFNULL(@OLD_TIME_ZONE, 'system') */;
/*!40101 SET SQL_MODE=IFNULL(@OLD_SQL_MODE, '') */;
/*!40014 SET FOREIGN_KEY_CHECKS=IFNULL(@OLD_FOREIGN_KEY_CHECKS, 1) */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40111 SET SQL_NOTES=IFNULL(@OLD_SQL_NOTES, 1) */;
